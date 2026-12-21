<?php

namespace App\Http\Controllers\FormLinks;

use App\Enums\OrderStatus;
use App\Enums\PoultryType;
use App\Http\Controllers\Controller;
use App\Models\Customer;
use App\Models\Order;
use App\Models\OrderItem;
use App\Services\OrderService;
use Closure;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Validation\ValidationException;
use Inertia\Inertia;
use Inertia\Response;

/**
 * A customer's own order form (/order/{token}), opened from a link we send
 * them on WhatsApp. No login: the secret link says who the customer is. They
 * pick the delivery day themselves; the order is the same as one from WhatsApp.
 * One order per day: sending again for the same day changes that order.
 */
class CustomerOrderFormController extends Controller
{
    /** How many days ahead a customer may order. */
    public const DAYS_AHEAD = 30;

    /** An order the customer can still change: not yet on the way. */
    private const EDITABLE = [OrderStatus::NeedsConfirmation, OrderStatus::Pending];

    public function show(string $token): Response
    {
        $customer = $this->customer($token);
        $today = today()->toDateString();

        // Their orders still to come, so they do not order the same thing twice.
        $upcoming = $customer->orders()
            ->with('items')
            ->where('delivery_date', '>=', $today)
            ->where('status', '!=', OrderStatus::Cancelled)
            ->orderBy('delivery_date')
            ->orderBy('id')
            ->limit(20)
            ->get();

        return Inertia::render('public/customer-order', [
            'token' => $token,
            'customer' => ['name' => $customer->name, 'address' => $customer->address],
            'today' => $today,
            'defaultDate' => today()->addDay()->toDateString(),
            'maxDate' => today()->addDays(self::DAYS_AHEAD)->toDateString(),
            'orders' => $upcoming->map(fn (Order $order) => [
                'id' => $order->id,
                'number' => $order->number(),
                'date' => Carbon::parse($order->delivery_date)->toDateString(),
                'status' => $order->status->value,
                'note' => $order->note,
                // Not yet on the way: the customer can still change it from the form.
                'editable' => in_array($order->status, self::EDITABLE, true),
                'items' => $order->items->map(fn (OrderItem $item) => [
                    'poultry_type' => $item->poultry_type->value,
                    'quantity' => (float) $item->quantity,
                    'kg_per_maund' => (float) $item->kg_per_maund,
                    // As typed in the form: broiler in maund, breeder in kg, layer in pieces.
                    'trade_quantity' => $item->poultry_type->toTrade($item->quantity),
                ])->values(),
            ])->values(),
        ]);
    }

    public function store(Request $request, string $token, OrderService $orders): RedirectResponse
    {
        $customer = $this->customer($token);

        $data = $request->validate([
            'date' => ['required', 'date_format:Y-m-d', 'after_or_equal:today', 'before_or_equal:+'.self::DAYS_AHEAD.' days'],
            // Each quantity in the unit it is sold in: broiler in maund, breeder in kg, layer in pieces.
            'quantities' => ['required', 'array', function (string $attribute, mixed $value, Closure $fail): void {
                if (! collect(PoultryType::cases())->contains(fn (PoultryType $type) => (float) ($value[$type->value] ?? 0) > 0)) {
                    $fail(__('Enter how much you need.'));
                }
            }],
            'quantities.*' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        $items = collect(PoultryType::cases())
            ->filter(fn (PoultryType $type) => (float) ($data['quantities'][$type->value] ?? 0) > 0)
            ->map(fn (PoultryType $type) => [
                'poultry_type' => $type,
                'quantity' => $type->toBase((float) $data['quantities'][$type->value], $type->tradeUnit()),
                'discount' => $customer->discountFor($type),
            ])
            ->values()
            ->all();

        $date = $data['date'];
        $existing = $this->orderFor($customer, $date);

        if ($existing !== null) {
            // One order per day: sending again changes the order they already have.
            if (! in_array($existing->status, self::EDITABLE, true)) {
                throw ValidationException::withMessages([
                    'date' => __('Your order for this day is already on the way. Please call us to change it.'),
                ]);
            }

            $orders->update($existing, $date, $items, $data['note'] ?? null);

            $this->toast(__('Thank you! Your order for :date is changed.', [
                'date' => Carbon::parse($date)->format('D j M'),
            ]));

            return to_route('customer-form.show', $token);
        }

        $orders->create(
            $customer,
            $date,
            $items,
            note: $data['note'] ?? null,
            source: 'link',
            // A customer not checked yet: the office looks first.
            status: $customer->needs_review ? OrderStatus::NeedsConfirmation : OrderStatus::Pending,
        );

        $this->toast(__('Thank you! Your order for :date is received.', [
            'date' => Carbon::parse($date)->format('D j M'),
        ]));

        return to_route('customer-form.show', $token);
    }

    /** The customer's order for this day (the newest one), if they have one. */
    private function orderFor(Customer $customer, string $date): ?Order
    {
        return $customer->orders()
            ->where('delivery_date', $date)
            ->where('status', '!=', OrderStatus::Cancelled)
            ->latest('id')
            ->first();
    }

    /** The active customer this link belongs to; an old or wrong link is "not found". */
    private function customer(string $token): Customer
    {
        return Customer::query()->where('form_token', $token)->where('is_active', true)->firstOrFail();
    }
}
