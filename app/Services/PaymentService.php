<?php

namespace App\Services;

use App\Enums\ClearanceStatus;
use App\Enums\OrderStatus;
use App\Enums\PaymentMethod;
use App\Enums\PaymentSource;
use App\Enums\WebhookEvent;
use App\Exceptions\BusinessRuleException;
use App\Http\Resources\PaymentResource;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Payment;
use App\Models\User;
use App\Services\Webhooks\WebhookDispatcher;
use App\Support\Activity;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

/**
 * Money received from customers.
 *
 * One collection can pay off several deliveries. The money is used in this order:
 *   1. the delivery it was collected for (when one is given)
 *   2. unpaid deliveries from before the day of the payment, oldest first
 *   3. the customer's opening balance (their old dues)
 *   4. the deliveries of the day itself
 *   5. anything left over is kept as an advance
 * Each part becomes its own payment row, all sharing one receipt number.
 *
 * A cheque starts as "waiting to clear". It counts as paid straight away;
 * if it bounces, every part of its receipt stops counting and the deliveries
 * it paid are owed again.
 */
class PaymentService
{
    public function __construct(private readonly WebhookDispatcher $webhooks) {}

    /**
     * @return Collection<int, Payment>
     */
    public function collect(
        Customer $customer,
        float $amount,
        ?string $date = null,
        PaymentMethod $method = PaymentMethod::Cash,
        ?User $by = null,
        ?Order $order = null,
        ?string $note = null,
        PaymentSource $source = PaymentSource::Collection,
        ?string $reference = null,
        ?ClearanceStatus $status = null,
    ): Collection {
        $amount = round($amount, 2);
        $status ??= ClearanceStatus::defaultFor($method);

        if ($status === ClearanceStatus::Bounced) {
            throw new BusinessRuleException(__('A new payment cannot be saved as bounced.'));
        }

        if ($amount <= 0) {
            throw new BusinessRuleException(__('Enter an amount greater than zero.'));
        }

        if ($order && $order->customer_id !== $customer->id) {
            throw new BusinessRuleException(__('This delivery belongs to a different customer.'));
        }

        $date ??= today()->toDateString();
        $receipt = 'R'.now()->format('ymd').'-'.Str::upper(Str::random(6));

        $payments = DB::transaction(function () use ($customer, $amount, $date, $method, $by, $order, $note, $source, $receipt, $reference, $status) {
            $remaining = $amount;
            /** @var Collection<int, Payment> $rows */
            $rows = new Collection;

            $base = [
                'customer_id' => $customer->id,
                'paid_on' => $date,
                'method' => $method,
                'source' => $source,
                'status' => $status,
                'reference' => $reference !== null && trim($reference) !== '' ? trim($reference) : null,
                'cleared_on' => $status === ClearanceStatus::Cleared ? $date : null,
                'receipt' => $receipt,
                'note' => $note,
                'collected_by' => $by?->id,
            ];

            $payOrder = function (Order $target) use (&$remaining, $rows, $base): void {
                $owed = $target->outstanding();

                if ($remaining <= 0 || $owed <= 0) {
                    return;
                }

                $pay = min($remaining, $owed);

                $rows->push(Payment::create($base + [
                    'order_id' => $target->id,
                    'amount' => $pay,
                    'balance_before' => $owed,
                    'balance_after' => round($owed - $pay, 2),
                ]));

                $target->update(['paid_amount' => round((float) $target->paid_amount + $pay, 2)]);
                $remaining = round($remaining - $pay, 2);
            };

            if ($order) {
                $payOrder($order);
            }

            $unpaid = $customer->orders()
                ->whereIn('status', OrderStatus::delivered())
                ->whereColumn('paid_amount', '<', 'total_amount')
                ->when($order, fn ($q) => $q->whereKeyNot($order?->id))
                ->orderBy('delivery_date')
                ->orderBy('id')
                ->get();

            // The old dues come after the earlier deliveries, but before the day's own.
            [$earlier, $sameDay] = $unpaid->partition(fn (Order $o) => substr((string) $o->delivery_date, 0, 10) < $date);

            $earlier->each($payOrder);

            $opening = $customer->openingOutstanding();

            if ($remaining > 0 && $opening > 0) {
                $pay = min($remaining, $opening);

                $rows->push(Payment::create($base + [
                    'order_id' => null,
                    'amount' => $pay,
                    'balance_before' => $opening,
                    'balance_after' => round($opening - $pay, 2),
                    'note' => trim('Opening balance. '.$note),
                ]));

                $remaining = round($remaining - $pay, 2);
            }

            $sameDay->each($payOrder);

            if ($remaining > 0) {
                $rows->push(Payment::create($base + [
                    'order_id' => null,
                    'amount' => $remaining,
                    'balance_before' => 0,
                    'balance_after' => 0,
                    'note' => trim('Advance. '.$note),
                ]));
            }

            return $rows;
        });

        $balance = $customer->fresh()?->balance() ?? 0.0;

        Activity::log(
            'payment.collected',
            'Collected Rs '.number_format($amount)." from {$customer->name}",
            $customer,
            ['receipt' => $receipt, 'amount' => $amount],
            $by,
        );

        $this->webhooks->dispatch(WebhookEvent::PaymentCollected, [
            'receipt' => $receipt,
            'amount' => $amount,
            'paid_on' => $date,
            'method' => $method->value,
            'source' => $source->value,
            'status' => $status->value,
            'reference' => $payments->first()?->reference,
            'customer' => ['id' => $customer->id, 'name' => $customer->name, 'balance' => $balance],
            'collected_by' => $by?->only(['id', 'name']),
            'payments' => PaymentResource::collection($payments->load('order'))->resolve(),
        ]);

        return $payments;
    }

    /**
     * The bill of a delivery came down after it was paid (birds found dead).
     * The money paid above the new bill is the customer's again: it is taken
     * off this delivery's payments, newest first, and kept under the same
     * receipt as the customer's credit. That credit pays their old balance
     * first; the rest is an advance (see useAdvance).
     *
     * Nothing is added or lost: every receipt keeps its total, so the cash a
     * driver took still adds up. For the same reason the first payment taken
     * at the door stays on its delivery (even at Rs 0): reports find the
     * driver through it.
     *
     * @return float the money that became credit
     */
    public function releaseOverpayment(Order $order, string $why): float
    {
        $excess = round((float) $order->paid_amount - (float) $order->total_amount, 2);

        if ($excess <= 0) {
            return 0.0;
        }

        return DB::transaction(function () use ($order, $excess, $why): float {
            $opening = $order->customer->openingOutstanding();
            $released = 0.0;

            $payments = Payment::query()->where('order_id', $order->id)->orderByDesc('id')->get();

            foreach ($payments as $payment) {
                $take = min(round($excess - $released, 2), (float) $payment->amount);

                if ($take <= 0) {
                    continue;
                }

                $toOpening = min($take, $opening);
                $opening = round($opening - $toOpening, 2);

                foreach ([[$toOpening, $opening + $toOpening, 'Opening balance'], [round($take - $toOpening, 2), 0.0, 'Advance']] as [$amount, $before, $label]) {
                    if ($amount > 0) {
                        $payment->replicate()->fill([
                            'order_id' => null,
                            'amount' => $amount,
                            'balance_before' => $before,
                            'balance_after' => round(max(0, $before - $amount), 2),
                            'note' => "{$label}. {$why}",
                        ])->save();
                    }
                }

                $left = round((float) $payment->amount - $take, 2);

                if ($left > 0 || $this->takenAtTheDoor($payment)) {
                    $payment->update(['amount' => $left, 'balance_before' => round((float) $payment->balance_after + $left, 2)]);
                } else {
                    $payment->delete();
                }

                $released = round($released + $take, 2);
            }

            $order->update(['paid_amount' => round((float) $order->paid_amount - $released, 2)]);

            return $released;
        });
    }

    /** The first row of a receipt the driver wrote at the door: it says whose cash the receipt is. */
    private function takenAtTheDoor(Payment $payment): bool
    {
        return $payment->source === PaymentSource::Delivery
            && ! Payment::query()->withBounced()->where('receipt', $payment->receipt)->where('id', '<', $payment->id)->exists();
    }

    /**
     * Money the customer has with us above everything they owe from before
     * (an advance) pays their unpaid deliveries, oldest first. The payment rows
     * move onto those deliveries; no money is added.
     *
     * @return float how much of the advance was used
     */
    public function useAdvance(Customer $customer): float
    {
        return DB::transaction(function () use ($customer): float {
            // Rows without a delivery pay the old balance first; what is above it is the advance.
            $rows = Payment::query()
                ->where('customer_id', $customer->id)
                ->whereNull('order_id')
                ->where('amount', '>', 0)
                ->orderByRaw('balance_before > 0')
                ->orderByDesc('id')
                ->get()
                ->all();

            $available = round(array_sum(array_map(fn (Payment $p) => (float) $p->amount, $rows)) - (float) $customer->opening_balance, 2);

            if ($available <= 0) {
                return 0.0;
            }

            $orders = $customer->orders()
                ->whereIn('status', OrderStatus::delivered())
                ->whereColumn('paid_amount', '<', 'total_amount')
                ->orderBy('delivery_date')
                ->orderBy('id')
                ->get();

            $used = 0.0;

            foreach ($orders as $order) {
                while ($available > 0 && $rows !== [] && ($owed = $order->outstanding()) > 0) {
                    $row = $rows[0];
                    $pay = round(min($available, $owed, (float) $row->amount), 2);

                    if ($pay <= 0) {
                        break 2;
                    }

                    $on = ['order_id' => $order->id, 'balance_before' => $owed, 'balance_after' => round($owed - $pay, 2)];

                    if ($pay >= (float) $row->amount) {
                        $row->update($on);
                        array_shift($rows);
                    } else {
                        $row->update(['amount' => round((float) $row->amount - $pay, 2)]);
                        $row->replicate()->fill([...$on, 'amount' => $pay])->save();
                    }

                    $order->update(['paid_amount' => round((float) $order->paid_amount + $pay, 2)]);
                    $available = round($available - $pay, 2);
                    $used = round($used + $pay, 2);
                }
            }

            return $used;
        });
    }

    /**
     * The money of a cheque / transfer reached the account.
     *
     * @return Collection<int, Payment>
     */
    public function clear(string $receipt, ?string $date = null, ?User $by = null): Collection
    {
        $rows = $this->receiptRows($receipt);

        if ($rows->every(fn (Payment $p) => $p->status !== ClearanceStatus::Pending)) {
            throw new BusinessRuleException(__('This payment is not waiting to clear.'));
        }

        $date ??= today()->toDateString();

        DB::transaction(function () use ($rows, $date) {
            $rows->where('status', ClearanceStatus::Pending)->each(
                fn (Payment $p) => $p->update(['status' => ClearanceStatus::Cleared, 'cleared_on' => $date]),
            );
        });

        $customer = $rows->first()->customer;

        Activity::log(
            'payment.cleared',
            'Payment of Rs '.number_format((float) $rows->sum('amount'))." from {$customer->name} cleared",
            $customer,
            ['receipt' => $receipt, 'amount' => (float) $rows->sum('amount')],
            $by,
        );

        return $rows;
    }

    /**
     * The cheque / transfer never arrived. Every part of the receipt stops
     * counting and the deliveries it paid are owed again.
     *
     * @return Collection<int, Payment>
     */
    public function bounce(string $receipt, ?string $reason = null, ?User $by = null): Collection
    {
        $rows = $this->receiptRows($receipt);

        if ($rows->every(fn (Payment $p) => $p->status !== ClearanceStatus::Pending)) {
            throw new BusinessRuleException(__('Only a payment that is waiting to clear can bounce.'));
        }

        $pending = $rows->where('status', ClearanceStatus::Pending);
        $amount = round((float) $pending->sum('amount'), 2);

        DB::transaction(function () use ($pending, $reason) {
            $pending->each(function (Payment $payment) use ($reason) {
                if ($payment->order) {
                    $payment->order->update([
                        'paid_amount' => max(0, round((float) $payment->order->paid_amount - (float) $payment->amount, 2)),
                    ]);
                }

                $payment->update([
                    'status' => ClearanceStatus::Bounced,
                    'bounced_on' => today()->toDateString(),
                    'status_note' => $reason !== null && trim($reason) !== '' ? trim($reason) : null,
                ]);
            });
        });

        $customer = $rows->first()->customer;

        Activity::log(
            'payment.bounced',
            'Payment of Rs '.number_format($amount)." from {$customer->name} bounced",
            $customer,
            ['receipt' => $receipt, 'amount' => $amount, 'reason' => $reason],
            $by,
        );

        return $rows;
    }

    /**
     * Every row of one receipt, bounced ones included, oldest first.
     *
     * @return Collection<int, Payment>
     */
    public function receiptRows(string $receipt): Collection
    {
        $rows = Payment::query()->withBounced()
            ->with('customer', 'order', 'collector')
            ->where('receipt', $receipt)
            ->orderBy('id')
            ->get();

        if ($rows->isEmpty()) {
            throw new BusinessRuleException(__('This receipt was not found.'));
        }

        return $rows;
    }

    /** Remove a payment that was entered by mistake. */
    public function void(Payment $payment, ?User $by = null): void
    {
        DB::transaction(function () use ($payment, $by) {
            // A bounced payment already gave its money back to the delivery.
            if ($payment->order && $payment->status !== ClearanceStatus::Bounced) {
                $payment->order->update([
                    'paid_amount' => max(0, round((float) $payment->order->paid_amount - (float) $payment->amount, 2)),
                ]);
            }

            Activity::log(
                'payment.removed',
                'Removed a payment of Rs '.number_format((float) $payment->amount)." from {$payment->customer->name}",
                $payment->customer,
                ['receipt' => $payment->receipt, 'amount' => (float) $payment->amount],
                $by,
            );

            $payment->delete();
        });
    }
}
