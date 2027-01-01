<?php

use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\CollectionController;
use App\Http\Controllers\Api\CustomerController;
use App\Http\Controllers\Api\DeliveryRouteController;
use App\Http\Controllers\Api\DriverTaskController;
use App\Http\Controllers\Api\FleetController;
use App\Http\Controllers\Api\OrderController;
use App\Http\Controllers\Api\PaymentController;
use App\Http\Controllers\Api\PurchasePlanController;
use App\Http\Controllers\Api\RateController;
use App\Http\Controllers\Api\ReportController;
use App\Http\Controllers\Api\StockController;
use App\Http\Controllers\Api\TripController;
use App\Http\Controllers\Api\VendorController;
use App\Http\Controllers\Api\WebsiteContactController;
use App\Http\Controllers\Api\WebsiteOrderController;
use App\Http\Middleware\EnsureRequestIsFromWebsite;
use Illuminate\Support\Facades\Route;

/*
| REST API for the mobile app and other systems. Base URL: /api/v1
|
| 1. POST /api/v1/login  -> { token }
| 2. Send "Authorization: Bearer <token>" and "Accept: application/json" on every request.
|
| Quantities and rates are stored per kg (broiler, breeder) or per piece (layer). Anywhere a
| quantity is sent you may add "unit": "kg" | "maund" | "piece"; one maund is 40 kg.
| Roles decide what a token may do (see App\Enums\UserRole). docs/API.md has examples.
*/

Route::prefix('v1')->name('api.')->group(function () {
    Route::post('login', [AuthController::class, 'login'])->middleware('throttle:10,1')->name('login');

    // Orders and messages from the public website, which signs in with WEBSITE_API_KEY and not as a user.
    Route::middleware(['throttle:60,1', EnsureRequestIsFromWebsite::class])->prefix('website')->name('website.')->group(function () {
        Route::post('orders', [WebsiteOrderController::class, 'store'])->name('orders.store');
        Route::post('contact-requests', [WebsiteContactController::class, 'store'])->name('contact-requests.store');
    });

    Route::middleware(['auth:sanctum', 'throttle:240,1'])->group(function () {
        Route::get('me', [AuthController::class, 'me'])->name('me');
        Route::post('logout', [AuthController::class, 'logout'])->name('logout');

        /* ---- Driver app: my tasks today and my updates ---- */
        Route::middleware('allow:driver,operations')->prefix('driver')->name('driver.')->group(function () {
            Route::get('tasks', [DriverTaskController::class, 'index'])->name('tasks');
            Route::post('pickups/{pickup}/collect', [DriverTaskController::class, 'collect'])->name('pickups.collect');
            Route::post('pickups/{pickup}/guarantee', [DriverTaskController::class, 'finishGuarantee'])->name('pickups.guarantee');
            // Sold on the way, and changing what a customer on the list gets.
            Route::get('trips/{trip}/customers', [DriverTaskController::class, 'customers'])->name('trips.customers');
            Route::post('orders', [DriverTaskController::class, 'store'])->name('orders.store');
            Route::put('orders/{order}', [DriverTaskController::class, 'update'])->name('orders.update');
            Route::post('orders/{order}/start', [DriverTaskController::class, 'start'])->name('orders.start');
            Route::post('orders/{order}/deliver', [DriverTaskController::class, 'deliver'])->name('orders.deliver');
            Route::post('orders/{order}/fail', [DriverTaskController::class, 'fail'])->name('orders.fail');
            Route::post('transfers/{transfer}/receive', [DriverTaskController::class, 'receiveTransfer'])->name('transfers.receive');
            Route::post('returns', [DriverTaskController::class, 'storeReturn'])->name('returns.store');
            Route::post('trips/{trip}/unload', [DriverTaskController::class, 'unload'])->name('trips.unload');
            Route::post('trips/{trip}/end', [DriverTaskController::class, 'endTrip'])->name('trips.end');
        });

        /* ---- Office: purchasing, orders, drivers, stock ---- */
        Route::middleware('allow:operations')->group(function () {
            // Vendors and brokers
            Route::apiResource('vendors', VendorController::class);
            Route::get('vendors/{vendor}/ledger', [VendorController::class, 'ledger'])->name('vendors.ledger');
            Route::post('vendors/{vendor}/payments', [VendorController::class, 'pay'])->name('vendors.pay');

            // Vendor rates
            Route::get('rates', [RateController::class, 'index'])->name('rates.index');
            Route::get('rates/compare', [RateController::class, 'compare'])->name('rates.compare');
            Route::get('rates/history', [RateController::class, 'history'])->name('rates.history');
            Route::post('rates', [RateController::class, 'store'])->name('rates.store');
            Route::post('rates/{rate}/select', [RateController::class, 'select'])->name('rates.select');
            Route::delete('rates/{rate}', [RateController::class, 'destroy'])->name('rates.destroy');

            // Purchase planning (a plan is addressed by its date)
            Route::prefix('purchase-plans/{date}')->where(['date' => '\d{4}-\d{2}-\d{2}'])->name('purchase-plans.')->group(function () {
                Route::get('/', [PurchasePlanController::class, 'show'])->name('show');
                Route::post('items', [PurchasePlanController::class, 'storeItem'])->name('items.store');
                Route::post('confirm', [PurchasePlanController::class, 'confirm'])->name('confirm');
                Route::post('reopen', [PurchasePlanController::class, 'reopen'])->name('reopen');
                Route::post('send', [PurchasePlanController::class, 'send'])->name('send');
            });
            Route::prefix('purchase-plan-items/{item}')->name('purchase-plan-items.')->group(function () {
                Route::put('/', [PurchasePlanController::class, 'updateItem'])->name('update');
                Route::delete('/', [PurchasePlanController::class, 'destroyItem'])->name('destroy');
                Route::post('assign', [PurchasePlanController::class, 'assignItem'])->name('assign');
                Route::post('collect', [PurchasePlanController::class, 'collectItem'])->name('collect');
                Route::post('guarantee', [PurchasePlanController::class, 'finishGuarantee'])->name('guarantee');
                Route::post('undo', [PurchasePlanController::class, 'undoCollect'])->name('undo');
            });

            // Customers (reading is also open to the accountant, below)
            Route::post('customers', [CustomerController::class, 'store'])->name('customers.store');
            Route::put('customers/{customer}', [CustomerController::class, 'update'])->name('customers.update');
            Route::delete('customers/{customer}', [CustomerController::class, 'destroy'])->name('customers.destroy');

            // The usual delivery route (which customer is visited first, second, ...)
            Route::get('delivery-route', [DeliveryRouteController::class, 'index'])->name('delivery-route.index');
            Route::put('delivery-route', [DeliveryRouteController::class, 'update'])->name('delivery-route.update');

            // Customer orders and delivery status
            Route::post('orders/assign', [OrderController::class, 'assign'])->name('orders.assign');
            Route::post('orders/send', [OrderController::class, 'send'])->name('orders.send');
            Route::apiResource('orders', OrderController::class);
            Route::post('orders/{order}/confirm', [OrderController::class, 'confirm'])->name('orders.confirm');
            Route::post('orders/{order}/cancel', [OrderController::class, 'cancel'])->name('orders.cancel');
            Route::post('orders/{order}/start', [OrderController::class, 'start'])->name('orders.start');
            Route::post('orders/{order}/deliver', [OrderController::class, 'deliver'])->name('orders.deliver');
            Route::post('orders/{order}/fail', [OrderController::class, 'fail'])->name('orders.fail');
            Route::post('orders/{order}/reopen', [OrderController::class, 'reopen'])->name('orders.reopen');
            Route::get('selling-rates', [OrderController::class, 'sellingRates'])->name('selling-rates.index');
            Route::post('selling-rates', [OrderController::class, 'setSellingRate'])->name('selling-rates.store');

            // Drivers and vehicles
            Route::get('drivers', [FleetController::class, 'drivers'])->name('drivers.index');
            Route::post('drivers', [FleetController::class, 'storeDriver'])->name('drivers.store');
            Route::get('drivers/{driver}', [FleetController::class, 'showDriver'])->name('drivers.show');
            Route::put('drivers/{driver}', [FleetController::class, 'updateDriver'])->name('drivers.update');
            Route::delete('drivers/{driver}', [FleetController::class, 'destroyDriver'])->name('drivers.destroy');
            Route::get('vehicles', [FleetController::class, 'vehicles'])->name('vehicles.index');
            Route::post('vehicles', [FleetController::class, 'storeVehicle'])->name('vehicles.store');
            Route::get('vehicles/{vehicle}', [FleetController::class, 'showVehicle'])->name('vehicles.show');
            Route::put('vehicles/{vehicle}', [FleetController::class, 'updateVehicle'])->name('vehicles.update');
            Route::delete('vehicles/{vehicle}', [FleetController::class, 'destroyVehicle'])->name('vehicles.destroy');

            // Driver and vehicle assignment
            Route::apiResource('trips', TripController::class);
            Route::post('trips/{trip}/assign', [TripController::class, 'assign'])->name('trips.assign');
            Route::put('trips/{trip}/route', [TripController::class, 'route'])->name('trips.route');
            Route::post('trips/{trip}/send', [TripController::class, 'send'])->name('trips.send');
            Route::post('trips/{trip}/unload', [TripController::class, 'unload'])->name('trips.unload');
            Route::post('trips/{trip}/end', [TripController::class, 'end'])->name('trips.end');
            Route::post('trips/{trip}/reopen', [TripController::class, 'reopen'])->name('trips.reopen');
            Route::post('trips/{trip}/handover', [TripController::class, 'handover'])->name('trips.handover');

            // Warehouse stock
            Route::get('stock', [StockController::class, 'index'])->name('stock.index');
            Route::get('stock/movements', [StockController::class, 'movements'])->name('stock.movements');
            Route::post('stock/returns', [StockController::class, 'storeReturn'])->name('stock.returns.store');
            Route::post('stock/losses', [StockController::class, 'storeLoss'])->name('stock.losses.store');
            Route::post('stock/adjustments', [StockController::class, 'storeAdjustment'])->name('stock.adjustments.store');

            // Special purchases straight into the warehouse
            Route::get('bulk-purchases', [StockController::class, 'purchases'])->name('bulk-purchases.index');
            Route::post('bulk-purchases', [StockController::class, 'storePurchase'])->name('bulk-purchases.store');
            Route::delete('bulk-purchases/{purchase}', [StockController::class, 'destroyPurchase'])->name('bulk-purchases.destroy');
        });

        /* ---- Accountant: who owes what, and collecting it ---- */
        Route::middleware('allow:payments')->group(function () {
            // One delivery day, customer by customer (default: yesterday).
            Route::get('collections', [CollectionController::class, 'index'])->name('collections.index');
            // The customer called: some birds were dead. They come off the bill of that delivery.
            Route::post('orders/{order}/dead', [OrderController::class, 'dead'])->name('orders.dead');

            Route::get('customers', [CustomerController::class, 'index'])->name('customers.index');
            Route::get('customers/{customer}', [CustomerController::class, 'show'])->name('customers.show');
            Route::get('customers/{customer}/orders', [CustomerController::class, 'orders'])->name('customers.orders');
            Route::get('customers/{customer}/payments', [CustomerController::class, 'payments'])->name('customers.payments');

            Route::get('payments', [PaymentController::class, 'index'])->name('payments.index');
            Route::get('payments/outstanding', [PaymentController::class, 'outstanding'])->name('payments.outstanding');
            Route::post('payments', [PaymentController::class, 'store'])->name('payments.store');
        });

        Route::delete('payments/{payment}', [PaymentController::class, 'destroy'])->middleware('allow:admin')->name('payments.destroy');

        /* ---- Reports ---- */
        Route::middleware('allow:reports')->group(function () {
            Route::get('dashboard', [ReportController::class, 'dashboard'])->name('dashboard');
            Route::get('reports/delivery-settlement', [ReportController::class, 'deliveries'])->name('reports.deliveries');
            Route::get('reports/collection-settlement', [ReportController::class, 'collections'])->name('reports.collections');
            Route::get('reports/summary', [ReportController::class, 'summary'])->name('reports.summary');
        });
    });
});
