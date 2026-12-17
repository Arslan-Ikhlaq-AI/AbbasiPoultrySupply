<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\BusinessRuleException;
use App\Http\Controllers\Controller;
use App\Http\Requests\CustomerRequest;
use App\Http\Resources\CustomerResource;
use App\Http\Resources\OrderResource;
use App\Http\Resources\PaymentResource;
use App\Models\Customer;
use App\Services\CustomerRouteService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;

class CustomerController extends Controller
{
    public function __construct(private readonly CustomerRouteService $route) {}

    /** GET /customers?search=&owing=1 */
    public function index(Request $request): AnonymousResourceCollection
    {
        $term = $request->string('search')->trim()->toString();
        $digits = preg_replace('/\D+/', '', $term);

        $customers = Customer::query()
            ->withBalance()
            ->withCount('orders')
            ->when($term !== '', fn ($q) => $q->where(fn ($q) => $q
                ->where('name', 'like', "%{$term}%")
                ->when($digits !== '' && $digits !== null, fn ($q) => $q->orWhere('phone', 'like', "%{$digits}%"))))
            ->orderBy('name')
            ->get();

        return CustomerResource::collection(
            $request->boolean('owing') ? $customers->filter(fn (Customer $c) => $c->balance() > 0)->values() : $customers,
        );
    }

    public function store(CustomerRequest $request): JsonResponse
    {
        $customer = Customer::create($request->validated());
        $this->route->follow($customer, $request->validated());

        return (new CustomerResource($customer))->response()->setStatusCode(201);
    }

    public function show(Customer $customer): CustomerResource
    {
        return new CustomerResource($customer->loadCount('orders'));
    }

    public function update(CustomerRequest $request, Customer $customer): CustomerResource
    {
        $customer->update([...$request->validated(), 'needs_review' => false]);
        $this->route->follow($customer, $request->validated());

        return new CustomerResource($customer);
    }

    public function destroy(Customer $customer): JsonResponse
    {
        if ($customer->orders()->exists() || $customer->payments()->exists()) {
            throw new BusinessRuleException('This customer has orders or payments, so it cannot be deleted. Mark it inactive instead.');
        }

        $this->route->place($customer, null);
        $customer->delete();

        return response()->json(null, 204);
    }

    /** Order history. */
    public function orders(Customer $customer): AnonymousResourceCollection
    {
        return OrderResource::collection(
            $customer->orders()->with('items', 'trip.driver', 'trip.vehicle')->orderByDesc('delivery_date')->orderByDesc('id')->paginate(50),
        );
    }

    /** Payment history. */
    public function payments(Customer $customer): AnonymousResourceCollection
    {
        return PaymentResource::collection(
            $customer->payments()->withBounced()->with('order', 'collector')->orderByDesc('paid_on')->orderByDesc('id')->paginate(50),
        );
    }
}
