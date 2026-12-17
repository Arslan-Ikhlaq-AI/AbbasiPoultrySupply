<?php

namespace App\Http\Controllers\Api;

use App\Enums\OrderStatus;
use App\Enums\PoultryType;
use App\Http\Controllers\Controller;
use App\Http\Requests\WebsiteOrderRequest;
use App\Models\Customer;
use App\Models\Order;
use App\Models\OrderItem;
use App\Services\OrderService;
use App\Support\PhoneNumber;
use Illuminate\Http\JsonResponse;

/**
 * Orders from the public website. Anyone can type any phone number there, so
 * every order waits for a person to check it, and the answer says nothing
 * about the customer.
 */
class WebsiteOrderController extends Controller
{
    /** The same order from the same number within this many minutes is a repeat, not a second order. */
    private const DUPLICATE_MINUTES = 10;

    public function __construct(private readonly OrderService $orders) {}

    /** POST /website/orders */
    public function store(WebsiteOrderRequest $request): JsonResponse
    {
        $phone = $request->phone();
        $date = (string) $request->validated('delivery_date');
        $items = $request->items();

        $customer = Customer::firstOrCreate(['phone' => $phone], [
            'name' => 'New customer '.PhoneNumber::display($phone),
            'needs_review' => true,
            'source' => 'website',
        ]);

        $order = $this->repeatOf($customer, $date, $items);
        $created = $order === null;

        $order ??= $this->orders->create(
            $customer,
            $date,
            $items,
            source: 'website',
            status: OrderStatus::NeedsConfirmation,
        );

        return response()->json(['data' => [
            'id' => $order->id,
            'number' => $order->number(),
            'delivery_date' => $date,
        ]], $created ? 201 : 200);
    }

    /**
     * The order this one repeats, when the customer pressed the button twice.
     *
     * @param  list<array{poultry_type: PoultryType, quantity: float}>  $items
     */
    private function repeatOf(Customer $customer, string $date, array $items): ?Order
    {
        $wanted = collect($items)
            ->mapWithKeys(fn (array $item) => [$item['poultry_type']->value => $item['quantity']])
            ->sortKeys()
            ->all();

        return $customer->orders()
            ->with('items')
            ->where('source', 'website')
            ->where('delivery_date', $date)
            ->where('status', '!=', OrderStatus::Cancelled)
            ->where('created_at', '>=', now()->subMinutes(self::DUPLICATE_MINUTES))
            ->get()
            ->first(fn (Order $order) => $order->items
                ->mapWithKeys(fn (OrderItem $item) => [$item->poultry_type->value => (float) $item->quantity])
                ->sortKeys()
                ->all() === $wanted);
    }
}
