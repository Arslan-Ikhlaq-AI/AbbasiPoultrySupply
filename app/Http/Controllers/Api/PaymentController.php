<?php

namespace App\Http\Controllers\Api;

use App\Enums\OrderStatus;
use App\Http\Controllers\Controller;
use App\Http\Requests\PaymentRequest;
use App\Http\Resources\CustomerResource;
use App\Http\Resources\PaymentResource;
use App\Models\Customer;
use App\Models\Order;
use App\Models\Payment;
use App\Services\PaymentService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class PaymentController extends Controller
{
    /** GET /payments?date=&from=&to=&customer_id=&source= */
    public function index(Request $request): AnonymousResourceCollection
    {
        $request->validate([
            'date' => ['nullable', 'date_format:Y-m-d'],
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d'],
        ]);

        return PaymentResource::collection(
            Payment::query()
                ->with('customer', 'order', 'collector')
                ->when($request->query('date'), fn ($q, $date) => $q->where('paid_on', $date))
                ->when($request->query('from'), fn ($q, $from) => $q->where('paid_on', '>=', $from))
                ->when($request->query('to'), fn ($q, $to) => $q->where('paid_on', '<=', $to))
                ->when($request->integer('customer_id'), fn ($q, $id) => $q->where('customer_id', $id))
                ->when($request->query('source'), fn ($q, $source) => $q->where('source', $source))
                ->orderByDesc('paid_on')
                ->orderByDesc('id')
                ->paginate(min(200, max(1, $request->integer('per_page', 50)))),
        );
    }

    /** GET /payments/outstanding  Customers who owe money, with their unpaid deliveries. */
    public function outstanding(Request $request): JsonResponse
    {
        $unpaid = Order::query()
            ->whereIn('status', OrderStatus::delivered())
            ->whereColumn('paid_amount', '<', 'total_amount')
            ->orderBy('delivery_date')
            ->get()
            ->groupBy('customer_id');

        $customers = Customer::query()->withBalance()->orderBy('name')->get()
            ->filter(fn (Customer $c) => $c->balance() > 0)
            ->sortByDesc(fn (Customer $c) => $c->balance());

        return response()->json([
            'total_outstanding' => round($customers->sum(fn (Customer $c) => $c->balance()), 2),
            'data' => $customers->map(fn (Customer $customer) => [
                'customer' => (new CustomerResource($customer))->resolve($request),
                'opening_outstanding' => $customer->openingOutstanding(),
                'deliveries' => ($unpaid->get($customer->id) ?? collect())->map(fn (Order $order) => [
                    'id' => $order->id,
                    'number' => $order->number(),
                    'delivery_date' => $order->delivery_date,
                    'total_amount' => (float) $order->total_amount,
                    'paid_amount' => (float) $order->paid_amount,
                    'outstanding' => $order->outstanding(),
                ])->values(),
            ])->values(),
        ]);
    }

    /**
     * Record money received. With order_id it pays that delivery first;
     * anything left over pays the customer's oldest deliveries.
     */
    public function store(PaymentRequest $request, PaymentService $payments): JsonResponse
    {
        $data = $request->validated();
        $customer = $this->one(Customer::class, $data['customer_id']);

        $rows = $payments->collect(
            $customer,
            (float) $data['amount'],
            $data['paid_on'] ?? null,
            $request->paymentMethod(),
            $request->user(),
            $this->maybe(Order::class, $data['order_id'] ?? null),
            $data['note'] ?? null,
            reference: $data['reference'] ?? null,
            status: $request->clearanceStatus(),
        );

        return response()->json([
            'receipt' => $rows->first()?->receipt,
            'amount' => (float) $data['amount'],
            'customer_balance' => $customer->fresh()?->balance(),
            'data' => PaymentResource::collection($rows->load('order'))->resolve($request),
        ], 201);
    }

    public function destroy(Request $request, Payment $payment, PaymentService $payments): JsonResponse
    {
        $payments->void($payment, $request->user());

        return response()->json(null, 204);
    }
}
