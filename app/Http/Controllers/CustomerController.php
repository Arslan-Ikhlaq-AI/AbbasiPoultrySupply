<?php

namespace App\Http\Controllers;

use App\Http\Requests\CustomerRequest;
use App\Http\Resources\CustomerResource;
use App\Http\Resources\OrderResource;
use App\Http\Resources\PaymentResource;
use App\Http\Resources\RouteStopResource;
use App\Models\Customer;
use App\Models\Driver;
use App\Models\SellingRate;
use App\Services\CustomerRouteService;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

class CustomerController extends Controller
{
    public function index(Request $request): Response
    {
        $customers = Customer::query()
            ->withBalance()
            ->withCount('orders')
            ->orderByDesc('needs_review')
            ->orderByDesc('is_active')
            ->orderBy('name')
            ->get();

        return Inertia::render('customers/index', [
            'customers' => $this->withFormLinks($request, $customers, CustomerResource::collection($customers)->resolve($request)),
            'totalOutstanding' => round($customers->sum(fn (Customer $c) => max(0, $c->balance())), 2),
        ]);
    }

    /** One customer: details, order history and payment history. */
    public function show(Request $request, Customer $customer): Response
    {
        $customer->loadSum('orders', 'total_amount')->loadSum('payments', 'amount')->loadCount('orders');

        return Inertia::render('customers/show', [
            'customer' => [
                ...(new CustomerResource($customer))->resolve($request),
                // The customer's own order form, for the office to send on WhatsApp.
                'form_url' => $request->user()?->allowed('operations') ? $customer->formUrl() : null,
            ],
            'openingOutstanding' => $customer->openingOutstanding(),
            'orders' => OrderResource::collection(
                $customer->orders()->with('items', 'trip.driver', 'trip.vehicle')->orderByDesc('delivery_date')->orderByDesc('id')->limit(100)->get(),
            )->resolve($request),
            'payments' => PaymentResource::collection(
                $customer->payments()->withBounced()->with('order', 'collector')->orderByDesc('paid_on')->orderByDesc('id')->limit(100)->get(),
            )->resolve($request),
            'today' => today()->toDateString(),
        ]);
    }

    /** Make a new order form link for the customer: the old one stops working. */
    public function resetFormLink(Customer $customer): RedirectResponse
    {
        $customer->resetFormLink();

        $this->toast(__('New order link made for :name. The old link no longer works.', ['name' => $customer->name]));

        return back();
    }

    /**
     * Each customer's own order form link (for the office only).
     *
     * @param  Collection<int, Customer>  $customers
     * @param  array<int, array<string, mixed>>  $rows
     * @return array<int, array<string, mixed>>
     */
    private function withFormLinks(Request $request, Collection $customers, array $rows): array
    {
        if (! $request->user()?->allowed('operations')) {
            return $rows;
        }

        $byId = $customers->keyBy('id');

        return array_map(fn (array $row) => [...$row, 'form_url' => $byId[$row['id']]->formUrl()], $rows);
    }

    /** The page to add a customer. */
    public function create(Request $request): Response
    {
        return $this->form($request, null);
    }

    /** The page to change a customer (and check one that came from WhatsApp). */
    public function edit(Request $request, Customer $customer): Response
    {
        return $this->form($request, $customer);
    }

    public function store(CustomerRequest $request, CustomerRouteService $route): RedirectResponse
    {
        $customer = Customer::create($request->validated());
        $route->follow($customer, $request->validated());

        $this->toast(__(':name added.', ['name' => $customer->name]));

        return to_route('customers.show', $customer);
    }

    public function update(CustomerRequest $request, Customer $customer, CustomerRouteService $route): RedirectResponse
    {
        // Saving the form means a person has checked a customer that came from WhatsApp.
        $customer->update([...$request->validated(), 'needs_review' => false]);
        $route->follow($customer, $request->validated());

        $this->toast(__(':name updated.', ['name' => $customer->name]));

        return to_route('customers.show', $customer);
    }

    public function destroy(Customer $customer, CustomerRouteService $route): RedirectResponse
    {
        if ($customer->orders()->exists() || $customer->payments()->exists()) {
            $this->toast(__(':name has orders or payments, so it cannot be deleted. Mark it inactive instead.', ['name' => $customer->name]), 'error');

            return back();
        }

        $route->place($customer, null);
        $customer->delete();

        $this->toast(__(':name deleted.', ['name' => $customer->name]));

        return to_route('customers.index');
    }

    private function form(Request $request, ?Customer $customer): Response
    {
        $today = today()->toDateString();

        return Inertia::render('customers/form', [
            'customer' => $customer ? (new CustomerResource($customer))->resolve($request) : null,
            // Today's rates, to show what the customer pays after the discount.
            'sellingRates' => SellingRate::forDay($today),
            // The usual delivery route, to choose where this customer comes on it.
            'route' => RouteStopResource::collection(app(CustomerRouteService::class)->stops())->resolve($request),
            // To choose who normally delivers to this customer.
            'drivers' => Driver::query()->active()->orderBy('name')->get(['id', 'name']),
        ]);
    }
}
