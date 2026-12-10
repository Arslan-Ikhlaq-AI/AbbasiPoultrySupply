<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\WorksWithDates;
use App\Http\Requests\DeliverOrderRequest;
use App\Http\Requests\StockQuantityRequest;
use App\Models\Order;
use App\Models\PurchasePlanItem;
use App\Models\User;
use App\Services\DriverTaskService;
use App\Services\OrderService;
use App\Services\PurchasePlanService;
use App\Services\StockService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The driver's own screen in the browser: the same tasks and actions the
 * mobile app gets from the API, for drivers who log in on the web.
 */
class DriverController extends Controller
{
    use WorksWithDates;

    public function index(Request $request, DriverTaskService $tasks): Response
    {
        return Inertia::render('driver/index', $tasks->tasks($this->user($request), today()->toDateString()));
    }

    public function collect(StockQuantityRequest $request, PurchasePlanItem $item, DriverTaskService $tasks, PurchasePlanService $plans): RedirectResponse
    {
        $tasks->authorizePickup($this->user($request), $item);
        $plans->collect($item, $request->quantity(), $request->user(), $request->validated('note'));

        $this->toast(__('Collected from :name.', ['name' => $item->vendor->name]));

        return to_route('driver.index');
    }

    public function start(Request $request, Order $order, DriverTaskService $tasks, OrderService $orders): RedirectResponse
    {
        $tasks->authorizeOrder($this->user($request), $order);
        $orders->start($order, $request->user());

        $this->toast(__('On the way.'));

        return to_route('driver.index');
    }

    public function deliver(DeliverOrderRequest $request, Order $order, DriverTaskService $tasks, OrderService $orders): RedirectResponse
    {
        $tasks->authorizeOrder($this->user($request), $order);

        $orders->deliver(
            $order,
            $request->quantities($order),
            $request->amountCollected(),
            $request->paymentMethod(),
            $request->user(),
            $request->validated('note'),
            $request->partial(),
        );

        $this->toast(__('Delivery saved.'));

        return to_route('driver.index');
    }

    public function fail(Request $request, Order $order, DriverTaskService $tasks, OrderService $orders): RedirectResponse
    {
        $tasks->authorizeOrder($this->user($request), $order);
        $data = $request->validate(['reason' => ['required', 'string', 'max:500']]);

        $orders->fail($order, $data['reason'], $request->user());

        $this->toast(__('Marked as not delivered.'), 'warning');

        return to_route('driver.index');
    }

    /** Unsold stock the driver has brought back. */
    public function storeReturn(StockQuantityRequest $request, DriverTaskService $tasks, StockService $stock): RedirectResponse
    {
        $trip = $tasks->tripFor($this->user($request), today()->toDateString());

        abort_if($trip === null, 403, 'You have no vehicle assigned today.');

        $stock->returnToWarehouse($request->poultryType(), $request->quantity(), $trip, $request->user(), $request->validated('note'));

        $this->toast(__('Return saved.'));

        return to_route('driver.index');
    }

    private function user(Request $request): User
    {
        /** @var User */
        return $request->user();
    }
}
