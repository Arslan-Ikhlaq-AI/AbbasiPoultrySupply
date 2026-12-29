<?php

namespace App\Services;

use App\Enums\PaymentMethod;
use App\Enums\PickupStatus;
use App\Enums\PoultryType;
use App\Enums\PurchaseKind;
use App\Models\Purchase;
use App\Models\PurchasePlanItem;
use App\Models\Vendor;
use App\Models\VendorPayment;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Collection;

/**
 * The vendor report: for each vendor every pickup and every payment between
 * two dates, with what we owed after each. The page, the PDF and the Excel
 * file all show exactly this.
 *
 * The filters only choose which lines are shown. The balance is always the
 * vendor's whole account, so it is the same as on the Payments page.
 *
 * @phpstan-type Filters array{from: string, to: string, vendor: int|null, vendor_kind: string|null, type: PoultryType|null, purchase_kind: PurchaseKind|null, show: string, method: PaymentMethod|null, balance: string}
 */
class VendorHistoryService
{
    /**
     * @param  Filters  $filters
     * @return array{vendors: list<array<string, mixed>>, totals: array<string, float|int>}
     */
    public function report(array $filters): array
    {
        ['from' => $from, 'to' => $to] = $filters;

        $vendors = Vendor::query()
            ->when($filters['vendor'], fn (Builder $q, int $id) => $q->whereKey($id))
            ->when($filters['vendor_kind'], fn (Builder $q, string $kind) => $q->where('kind', $kind))
            ->withSum(['purchases as bought_before' => fn (Builder $q) => $q->where('purchase_date', '<', $from)], 'amount')
            ->withSum(['payments as paid_before' => fn (Builder $q) => $q->where('paid_on', '<', $from)], 'amount')
            ->orderBy('name')->orderBy('id')->get();
        $ids = $vendors->modelKeys();

        $purchases = Purchase::query()->with('pickup')->whereIn('vendor_id', $ids)->whereBetween('purchase_date', [$from, $to])
            ->orderBy('purchase_date')->orderBy('id')->get()->groupBy('vendor_id');
        $payments = VendorPayment::query()->whereIn('vendor_id', $ids)->whereBetween('paid_on', [$from, $to])
            ->orderBy('paid_on')->orderBy('id')->get()->groupBy('vendor_id');
        // Taken on guarantee and not finished: there is no amount for these yet.
        $guarantees = PurchasePlanItem::query()->whereIn('vendor_id', $ids)
            ->where('on_guarantee', true)->where('status', PickupStatus::Collected)->whereNull('guarantee_finished_at')
            ->whereHas('plan', fn (Builder $q) => $q->whereBetween('plan_date', [$from, $to]))
            ->selectRaw('vendor_id, COUNT(*) as n')->groupBy('vendor_id')->toBase()->pluck('n', 'vendor_id');

        // Looking for certain lines: a vendor without any is left out.
        $picky = $filters['type'] || $filters['purchase_kind'] || $filters['method'] || $filters['show'] !== 'all';

        $list = $vendors
            ->map(fn (Vendor $v): array => $this->vendor(
                $v,
                $purchases->get($v->id) ?? new Collection,
                $payments->get($v->id) ?? new Collection,
                (int) ($guarantees[$v->id] ?? 0),
                $filters,
            ))
            ->filter(fn (array $v): bool => match ($filters['balance']) {
                'owed' => $v['closing'] > 0,
                'advance' => $v['closing'] < 0,
                'clear' => $v['closing'] == 0,
                default => true,
            })
            ->filter(fn (array $v): bool => $v['rows'] !== [] || $filters['vendor'] !== null
                || (! $picky && ($v['closing'] != 0 || $v['open_guarantees'] > 0)))
            ->values();

        return [
            'vendors' => array_values($list->all()),
            'totals' => [
                'vendors' => $list->count(),
                'pickups' => (int) $list->sum('pickups'),
                'amount' => round((float) $list->sum('amount'), 2),
                'paid' => round((float) $list->sum('paid'), 2),
                'owed' => round((float) $list->sum(fn (array $v) => max(0, $v['closing'])), 2),
                'advance' => round((float) $list->sum(fn (array $v) => max(0, -$v['closing'])), 2),
            ],
        ];
    }

    /**
     * One vendor's table. Each pickup is a line of its own. What was paid on a
     * day is on the last pickup of that day, or on its own line without one.
     *
     * @param  Collection<int, Purchase>  $purchases
     * @param  Collection<int, VendorPayment>  $payments
     * @param  Filters  $filters
     * @return array<string, mixed>
     */
    private function vendor(Vendor $vendor, Collection $purchases, Collection $payments, int $openGuarantees, array $filters): array
    {
        $day = fn (string $column) => fn ($row) => substr((string) $row->{$column}, 0, 10);
        $bought = $purchases->groupBy($day('purchase_date'));
        $paid = $payments->groupBy($day('paid_on'));

        $opening = round((float) $vendor->opening_balance + (float) $vendor->getAttribute('bought_before') - (float) $vendor->getAttribute('paid_before'), 2);
        $balance = $opening;
        $rows = [];

        foreach ($bought->keys()->merge($paid->keys())->unique()->sort() as $date) {
            $lines = [];

            foreach ($bought->get($date) ?? [] as $purchase) {
                $balance = round($balance + (float) $purchase->amount, 2);

                if ($this->showsPurchase($purchase, $filters)) {
                    $lines[] = $this->purchaseRow($date, $purchase, $balance);
                }
            }

            $dayPayments = $paid->get($date) ?? new Collection;
            $balance = round($balance - (float) $dayPayments->sum(fn (VendorPayment $p) => (float) $p->amount), 2);
            $shown = $dayPayments->filter(fn (VendorPayment $p) => $filters['show'] !== 'pickups'
                && ($filters['method'] === null || $p->method === $filters['method']));

            if ($shown->isNotEmpty()) {
                $line = array_pop($lines) ?? [
                    'date' => $date, 'type' => null, 'rate' => null, 'quantity' => null, 'unit' => null,
                    'weight' => null, 'stocking' => false, 'guarantee' => null, 'amount' => null,
                ];
                $lines[] = [
                    ...$line,
                    'payment' => round((float) $shown->sum(fn (VendorPayment $p) => (float) $p->amount), 2),
                    'methods' => $shown->map(fn (VendorPayment $p) => $p->method->label())->unique()->values()->all(),
                    'balance' => $balance,
                ];
            }

            array_push($rows, ...$lines);
        }

        return [
            'id' => $vendor->id,
            'name' => $vendor->name,
            'kind' => $vendor->kind,
            'phone_display' => $vendor->phoneDisplay(),
            'opening' => $opening,
            'closing' => $balance,
            'rows' => $rows,
            'pickups' => count(array_filter($rows, fn (array $r) => $r['amount'] !== null)),
            'amount' => round(array_sum(array_column($rows, 'amount')), 2),
            'paid' => round(array_sum(array_column($rows, 'payment')), 2),
            'weights' => $this->weights($rows),
            'open_guarantees' => $openGuarantees,
        ];
    }

    /** @param  Filters  $filters */
    private function showsPurchase(Purchase $purchase, array $filters): bool
    {
        return $filters['show'] !== 'payments'
            && ($filters['type'] === null || $purchase->poultry_type === $filters['type'])
            && ($filters['purchase_kind'] === null || $purchase->kind === $filters['purchase_kind']);
    }

    /** @return array<string, mixed> */
    private function purchaseRow(string $date, Purchase $purchase, float $balance): array
    {
        $type = $purchase->poultry_type;
        $quantity = (float) $type->toTrade($purchase->quantity);

        return [
            'date' => $date,
            'type' => $type->value,
            'rate' => $type->rateToTrade($purchase->rate),
            'quantity' => $quantity,
            'unit' => $type->tradeUnit()->short(),
            'weight' => $this->weight($quantity, $type),
            'stocking' => $purchase->kind === PurchaseKind::Stocking,
            'guarantee' => $this->guarantee($purchase),
            'amount' => (float) $purchase->amount,
            'payment' => null,
            'methods' => [],
            'balance' => $balance,
        ];
    }

    /** "Picked 100 pcs, delivered 90 pcs, ...": where a pickup on guarantee went. Null for any other. */
    private function guarantee(Purchase $purchase): ?string
    {
        $pickup = $purchase->pickup;

        if ($pickup === null || ! $pickup->on_guarantee || $pickup->guarantee_finished_at === null) {
            return null;
        }

        $type = $purchase->poultry_type;
        $text = fn (float|string|null $quantity): string => $this->weight((float) $type->toTrade($quantity ?? 0), $type);

        return implode(', ', array_filter([
            __('Picked :quantity', ['quantity' => $text($pickup->collected_quantity)]),
            __(':quantity delivered', ['quantity' => $text($pickup->deliveredQuantity())]),
            (float) $pickup->warehouse_quantity > 0 ? __(':quantity in the warehouse', ['quantity' => $text($pickup->warehouse_quantity)]) : null,
            (float) $pickup->died_quantity > 0 ? __(':quantity dead / lost', ['quantity' => $text($pickup->died_quantity)]) : null,
            (float) $pickup->given_back_quantity > 0 ? __(':quantity given back', ['quantity' => $text($pickup->given_back_quantity)]) : null,
        ]));
    }

    /**
     * The weight of all lines, one text per type: maund, kg and pieces cannot be added up.
     *
     * @param  list<array<string, mixed>>  $rows
     * @return list<string>
     */
    private function weights(array $rows): array
    {
        $weights = [];

        foreach (PoultryType::cases() as $type) {
            $total = array_sum(array_column(array_filter($rows, fn (array $r) => $r['type'] === $type->value), 'quantity'));

            if ($total > 0) {
                $weights[] = $this->weight($total, $type);
            }
        }

        return $weights;
    }

    private function weight(float $quantity, PoultryType $type): string
    {
        return rtrim(rtrim(number_format($quantity, 3), '0'), '.').' '.__($type->tradeUnit()->short());
    }
}
