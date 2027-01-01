<?php

namespace App\Http\Controllers;

use App\Http\Controllers\Concerns\WorksWithDates;
use App\Http\Requests\DeliverOrderRequest;
use App\Http\Requests\EndTripRequest;
use App\Http\Requests\GuaranteeRequest;
use App\Http\Requests\StockQuantityRequest;
use App\Http\Requests\UnloadRequest;
use App\Http\Requests\WeighedStockRequest;
use App\Models\Order;
use App\Models\PurchasePlanItem;
use App\Models\Trip;
use App\Models\TripTransfer;
use App\Models\User;
use App\Services\DriverTaskService;
use App\Services\GuaranteeService;
use App\Services\OrderService;
use App\Services\PurchasePlanService;
use App\Services\StockService;
use App\Services\TripService;
use App\Services\TripTransferService;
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
        $plans->collect($item, $request->quantity(), $request->user(), $request->validated('note'), $request->onGuarantee());

        $this->toast(__('Collected from :name.', ['name' => $item->vendor->name]));

        return to_route('driver.index');
    }

    /** Taken on guarantee: what was delivered, kept in the warehouse, died and went back to the vendor. */
    public function finishGuarantee(GuaranteeRequest $request, PurchasePlanItem $item, DriverTaskService $tasks, GuaranteeService $guarantee): RedirectResponse
    {
        $tasks->authorizeGuarantee($this->user($request), $item);
        $guarantee->finish($item, $request->died(), $request->givenBack(), $request->user(), $request->warehouse(), $request->delivered());

        $this->toast(__('Guarantee of :name finished.', ['name' => $item->vendor->name]));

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

        $quantities = $request->quantities($order);
        $tasks->assertInVehicle($order, $quantities, $request->losses($order));

        $orders->deliver(
            $order,
            $quantities,
            $request->amountCollected(),
            $request->paymentMethod(),
            $request->user(),
            $request->validated('note'),
            $request->partial(),
            $request->emptied($order),
            $request->bill(),
            $request->rates(),
            $request->losses($order),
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

    /** Birds taken over from another vehicle on the road. */
    public function receiveTransfer(WeighedStockRequest $request, TripTransfer $transfer, DriverTaskService $tasks, TripTransferService $transfers): RedirectResponse
    {
        $tasks->authorizeTransfer($this->user($request), $transfer);
        abort_unless($request->poultryType() === $transfer->poultry_type, 422);

        $transfers->receive($transfer, $request->quantity(), $request->user());

        $this->toast(__('Saved. It is in your vehicle now.'));

        return to_route('driver.index');
    }

    /** Unsold stock the driver has brought back. */
    public function storeReturn(WeighedStockRequest $request, DriverTaskService $tasks, StockService $stock): RedirectResponse
    {
        $trip = $tasks->returnTrip($this->user($request), $request->integer('trip_id') ?: null);

        abort_if($trip === null, 403, 'You have no vehicle assigned today.');

        $stock->assertOnVehicle($trip, $request->poultryType(), $request->quantity());

        $stock->returnToWarehouse($request->poultryType(), $request->quantity(), $trip, $request->user(), $request->validated('note'));

        $this->toast(__('Return saved.'));

        return to_route('driver.index');
    }

    /** Everything is done and the driver empties the vehicle in the warehouse. */
    public function unload(UnloadRequest $request, Trip $trip, DriverTaskService $tasks, TripService $trips): RedirectResponse
    {
        $tasks->authorizeTrip($this->user($request), $trip);
        $trips->unload($trip, $request->quantities(), $request->user());

        $this->toast(__('Unloaded in the warehouse. You can end the trip now.'));

        return to_route('driver.index');
    }

    /** Everything is delivered and the vehicle is empty: the trip leaves the driver's screen. */
    public function endTrip(EndTripRequest $request, Trip $trip, DriverTaskService $tasks, TripService $trips): RedirectResponse
    {
        $tasks->authorizeTrip($this->user($request), $trip);
        $trips->end($trip, $request->user(), $request->quantities());

        $this->toast(__('Trip ended. Well done!'));

        return to_route('driver.index');
    }

    private function user(Request $request): User
    {
        /** @var User */
        return $request->user();
    }
}
