<?php

use App\Http\Controllers\ActivityController;
use App\Http\Controllers\AssignmentController;
use App\Http\Controllers\BackupController;
use App\Http\Controllers\BulkPurchaseController;
use App\Http\Controllers\CashController;
use App\Http\Controllers\CollectionController;
use App\Http\Controllers\ContactRequestController;
use App\Http\Controllers\CustomerController;
use App\Http\Controllers\DailyRateController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\DaySheetController;
use App\Http\Controllers\DaySummaryController;
use App\Http\Controllers\DeliveryRouteController;
use App\Http\Controllers\DriverController;
use App\Http\Controllers\DriverSheetController;
use App\Http\Controllers\ExpenseController;
use App\Http\Controllers\FleetController;
use App\Http\Controllers\FormLinks\CustomerOrderFormController;
use App\Http\Controllers\FormLinks\VendorRateFormController;
use App\Http\Controllers\FullDayReportController;
use App\Http\Controllers\HomeController;
use App\Http\Controllers\MoneyController;
use App\Http\Controllers\OrderController;
use App\Http\Controllers\PaymentController;
use App\Http\Controllers\PurchasePlanController;
use App\Http\Controllers\ReportController;
use App\Http\Controllers\SellingRateController;
use App\Http\Controllers\SettlementController;
use App\Http\Controllers\StockReportController;
use App\Http\Controllers\SummaryReportController;
use App\Http\Controllers\TripController;
use App\Http\Controllers\UserController;
use App\Http\Controllers\VendorController;
use App\Http\Controllers\VendorPaymentController;
use App\Http\Controllers\VendorReportController;
use App\Http\Controllers\WarehouseController;
use App\Http\Controllers\WebhookController;
use App\Http\Controllers\WhatsAppController;
use Illuminate\Support\Facades\Route;

// The app has no public landing page: guests are sent on to the login screen,
// and each person who logs in lands on their own home page (see HomeController).
Route::get('/', HomeController::class)->name('home');

// Public: Meta asks for this address before WhatsApp can go live.
Route::view('privacy', 'public.privacy')->name('privacy');

// Form links: each vendor and customer has their own link, sent to them on WhatsApp.
// No login: the secret token in the link says who is filling the form.
Route::middleware('throttle:30,1')->where(['token' => '[A-Za-z0-9]{20,40}'])->group(function () {
    Route::get('rate/{token}', [VendorRateFormController::class, 'show'])->name('vendor-form.show');
    Route::post('rate/{token}', [VendorRateFormController::class, 'store'])->name('vendor-form.store');
    Route::get('order/{token}', [CustomerOrderFormController::class, 'show'])->name('customer-form.show');
    Route::post('order/{token}', [CustomerOrderFormController::class, 'store'])->name('customer-form.store');
});

/*
| Who may open what (see App\Enums\UserRole):
|   office      everyone who works in the office (owner, manager, accountant)
|   operations  rates, purchasing, orders, drivers, stock (owner, manager)
|   payments    collecting money (owner, manager, accountant)
|   reports     settlement and financial reports (owner, manager, accountant)
|   admin       staff logins, webhooks, audit log (owner only)
|   driver      the driver's own task screen
*/
Route::middleware(['auth', 'verified'])->group(function () {
    Route::get('dashboard', DashboardController::class)->middleware('allow:office')->name('dashboard');

    Route::middleware('allow:operations')->group(function () {
        // 1. Vendors and their daily rates
        Route::resource('vendors', VendorController::class)->except(['show']);
        Route::post('vendors/{vendor}/payments', [VendorController::class, 'pay'])->name('vendors.pay');
        // A new rate form link, when the old one was shared by mistake.
        Route::post('vendors/{vendor}/form-link', [VendorController::class, 'resetFormLink'])->name('vendors.form-link');

        // Money going out: what we owe vendors, paying them, and every payment made.
        Route::get('payments/vendors', [VendorPaymentController::class, 'index'])->name('vendor-payments.index');
        Route::post('payments/vendors/{vendor}', [VendorPaymentController::class, 'store'])->name('vendor-payments.store');

        Route::get('rates', [DailyRateController::class, 'index'])->name('rates.index');
        Route::post('rates', [DailyRateController::class, 'store'])->name('rates.store');
        Route::post('rates/{rate}/select', [DailyRateController::class, 'select'])->name('rates.select');
        Route::delete('rates/{rate}', [DailyRateController::class, 'destroy'])->name('rates.destroy');

        // The standard rate customers pay today (set from the dashboard)
        Route::post('selling-rates', [SellingRateController::class, 'store'])->name('selling-rates.store');

        // 2. Daily purchase plan
        Route::get('purchase-plan', [PurchasePlanController::class, 'index'])->name('purchase-plan.index');
        Route::post('purchase-plan/items', [PurchasePlanController::class, 'storeItem'])->name('purchase-plan.items.store');
        Route::put('purchase-plan/items/{item}', [PurchasePlanController::class, 'updateItem'])->name('purchase-plan.items.update');
        Route::delete('purchase-plan/items/{item}', [PurchasePlanController::class, 'destroyItem'])->name('purchase-plan.items.destroy');
        Route::post('purchase-plan/items/{item}/assign', [PurchasePlanController::class, 'assignItem'])->name('purchase-plan.items.assign');
        Route::post('purchase-plan/items/{item}/collect', [PurchasePlanController::class, 'collectItem'])->name('purchase-plan.items.collect');
        Route::post('purchase-plan/items/{item}/guarantee', [PurchasePlanController::class, 'finishGuarantee'])->name('purchase-plan.items.guarantee');
        Route::post('purchase-plan/items/{item}/undo', [PurchasePlanController::class, 'undoCollect'])->name('purchase-plan.items.undo');
        // Giving a pickup to a driver puts it on their phone: there is no confirm or send step.
        Route::post('purchase-plan/{plan}/assign', [PurchasePlanController::class, 'assignDriver'])->name('purchase-plan.assign');
        // Skip warehouse stock for a type, use part of it, or buy extra to fill it.
        Route::post('purchase-plan/{plan}/stock', [PurchasePlanController::class, 'stock'])->name('purchase-plan.stock');
        // "Fill the plan for me": what is still needed, from the cheapest vendors.
        Route::post('purchase-plan/{plan}/fill', [PurchasePlanController::class, 'fill'])->name('purchase-plan.fill');

        // Special days: buy straight into the warehouse
        Route::get('bulk-purchases', [BulkPurchaseController::class, 'index'])->name('bulk-purchases.index');
        Route::post('bulk-purchases', [BulkPurchaseController::class, 'store'])->name('bulk-purchases.store');
        Route::put('bulk-purchases/{purchase}', [BulkPurchaseController::class, 'update'])->name('bulk-purchases.update');
        Route::delete('bulk-purchases/{purchase}', [BulkPurchaseController::class, 'destroy'])->name('bulk-purchases.destroy');

        // 3. Customers and their orders
        Route::get('customers/create', [CustomerController::class, 'create'])->name('customers.create');
        Route::get('customers/{customer}/edit', [CustomerController::class, 'edit'])->name('customers.edit');
        Route::post('customers', [CustomerController::class, 'store'])->name('customers.store');
        Route::put('customers/{customer}', [CustomerController::class, 'update'])->name('customers.update');
        Route::delete('customers/{customer}', [CustomerController::class, 'destroy'])->name('customers.destroy');
        // A new order form link, when the old one was shared by mistake.
        Route::post('customers/{customer}/form-link', [CustomerController::class, 'resetFormLink'])->name('customers.form-link');

        // The usual delivery route: which customer is visited first, second, third...
        Route::get('delivery-route', [DeliveryRouteController::class, 'index'])->name('delivery-route.index');
        Route::put('delivery-route', [DeliveryRouteController::class, 'update'])->name('delivery-route.update');

        Route::get('orders', [OrderController::class, 'index'])->name('orders.index');
        Route::get('orders/create', [OrderController::class, 'create'])->name('orders.create');
        // The quick sheet (all customers at once) and "same orders as the last day".
        Route::get('orders/quick', [OrderController::class, 'quick'])->name('orders.quick');
        Route::post('orders/quick', [OrderController::class, 'storeQuick'])->name('orders.quick.store');
        Route::post('orders/copy', [OrderController::class, 'copy'])->name('orders.copy');
        Route::post('orders', [OrderController::class, 'store'])->name('orders.store');
        Route::get('orders/{order}/edit', [OrderController::class, 'edit'])->name('orders.edit');
        // Giving an order to a driver puts it on their phone.
        Route::post('orders/assign', [OrderController::class, 'assign'])->name('orders.assign');
        Route::post('orders/selling-rate', [OrderController::class, 'sellingRate'])->name('orders.selling-rate');
        Route::put('orders/{order}', [OrderController::class, 'update'])->name('orders.update');
        // One order with two vehicles: split it, put it together again, or send what was missing.
        Route::post('orders/{order}/split', [OrderController::class, 'split'])->name('orders.split');
        Route::post('orders/{order}/join', [OrderController::class, 'join'])->name('orders.join');
        Route::post('orders/{order}/rest', [OrderController::class, 'sendRest'])->name('orders.rest');
        Route::post('orders/{order}/confirm', [OrderController::class, 'confirm'])->name('orders.confirm');
        Route::post('orders/{order}/cancel', [OrderController::class, 'cancel'])->name('orders.cancel');
        Route::delete('orders/{order}', [OrderController::class, 'destroy'])->name('orders.destroy');
        Route::post('orders/{order}/start', [OrderController::class, 'start'])->name('orders.start');
        Route::post('orders/{order}/deliver', [OrderController::class, 'deliver'])->name('orders.deliver');
        Route::post('orders/{order}/fail', [OrderController::class, 'fail'])->name('orders.fail');
        Route::post('orders/{order}/reopen', [OrderController::class, 'reopen'])->name('orders.reopen');
        Route::post('orders/{order}/rates', [OrderController::class, 'rates'])->name('orders.rates');
        // The bill typed by hand, before or after delivery.
        Route::post('orders/{order}/bill', [OrderController::class, 'bill'])->name('orders.bill');

        // 4. Drivers and vehicles: who we have, and who drives what today
        Route::get('assignments', [AssignmentController::class, 'index'])->name('assignments.index');
        // Every driver's pickups and deliveries of a day on paper, for when there is no internet.
        Route::get('assignments/pdf', [DriverSheetController::class, 'day'])->name('assignments.pdf');
        // Every trip of every day, running or ended.
        Route::get('trips', [TripController::class, 'index'])->name('trips.index');
        Route::post('assignments', [AssignmentController::class, 'store'])->name('assignments.store');
        // Orders and pickups to a trip, or to a driver (who gets a trip when they have none).
        Route::post('assignments/give', [AssignmentController::class, 'give'])->name('assignments.give');
        // Share the waiting orders over the trips by what each vehicle has: look first, then give.
        Route::get('assignments/plan', [AssignmentController::class, 'plan'])->name('assignments.plan');
        Route::post('assignments/plan', [AssignmentController::class, 'applyPlan'])->name('assignments.plan.apply');
        // Birds one vehicle takes from another on the road.
        Route::post('assignments/{trip}/transfers', [AssignmentController::class, 'storeTransfer'])->name('assignments.transfers.store');
        Route::post('transfers/{transfer}/receive', [AssignmentController::class, 'receiveTransfer'])->name('transfers.receive');
        Route::post('transfers/{transfer}/cancel', [AssignmentController::class, 'cancelTransfer'])->name('transfers.cancel');
        // Sold from the vehicle on the way, to a regular customer or somebody new (as in the driver's app).
        Route::get('assignments/{trip}/sales', [AssignmentController::class, 'saleOptions'])->name('assignments.sales.options');
        Route::post('assignments/{trip}/sales', [AssignmentController::class, 'sell'])->name('assignments.sales.store');
        Route::post('assignments/repeat', [AssignmentController::class, 'repeat'])->name('assignments.repeat');
        Route::post('assignments/end-finished', [AssignmentController::class, 'endFinished'])->name('assignments.end-finished');
        Route::put('assignments/{trip}', [AssignmentController::class, 'update'])->name('assignments.update');
        Route::delete('assignments/{trip}', [AssignmentController::class, 'destroy'])->name('assignments.destroy');
        Route::post('assignments/{trip}/assign', [AssignmentController::class, 'assign'])->name('assignments.assign');
        Route::put('assignments/{trip}/route', [AssignmentController::class, 'route'])->name('assignments.route');
        Route::post('assignments/{trip}/handover', [AssignmentController::class, 'handover'])->name('assignments.handover');
        // Finished and settled: off the driver's app (and back on it, when ended by mistake).
        Route::post('assignments/{trip}/end', [AssignmentController::class, 'end'])->name('assignments.end');
        Route::post('assignments/{trip}/reopen', [AssignmentController::class, 'reopen'])->name('assignments.reopen');
        Route::post('assignments/{trip}/empty', [AssignmentController::class, 'emptyVehicle'])->name('assignments.empty');
        Route::post('assignments/{trip}/load', [AssignmentController::class, 'load'])->name('assignments.load');
        Route::delete('assignments/{trip}/load/{movement}', [AssignmentController::class, 'unload'])->name('assignments.unload');

        // Configuration: drivers and vehicles each have their own page. /fleet is the old link.
        Route::redirect('fleet', 'drivers')->name('fleet.index');
        Route::get('drivers', [FleetController::class, 'drivers'])->name('drivers.index');
        Route::get('vehicles', [FleetController::class, 'vehicles'])->name('vehicles.index');
        Route::post('fleet/drivers', [FleetController::class, 'storeDriver'])->name('fleet.drivers.store');
        Route::put('fleet/drivers/{driver}', [FleetController::class, 'updateDriver'])->name('fleet.drivers.update');
        Route::delete('fleet/drivers/{driver}', [FleetController::class, 'destroyDriver'])->name('fleet.drivers.destroy');
        Route::post('fleet/vehicles', [FleetController::class, 'storeVehicle'])->name('fleet.vehicles.store');
        Route::put('fleet/vehicles/{vehicle}', [FleetController::class, 'updateVehicle'])->name('fleet.vehicles.update');
        Route::delete('fleet/vehicles/{vehicle}', [FleetController::class, 'destroyVehicle'])->name('fleet.vehicles.destroy');

        // 6. Warehouse and unsold stock
        Route::get('warehouse', [WarehouseController::class, 'index'])->name('warehouse.index');
        Route::post('warehouse/returns', [WarehouseController::class, 'storeReturn'])->name('warehouse.returns.store');
        Route::post('warehouse/losses', [WarehouseController::class, 'storeLoss'])->name('warehouse.losses.store');
        Route::post('warehouse/adjustments', [WarehouseController::class, 'storeAdjustment'])->name('warehouse.adjustments.store');
        Route::post('warehouse/trips/{trip}/settle', [WarehouseController::class, 'settle'])->name('warehouse.settle');
        // Stock reports: day by day, and the overall picture between two dates.
        Route::get('warehouse/daily', [StockReportController::class, 'daily'])->name('warehouse.daily');
        Route::get('warehouse/daily/export', [StockReportController::class, 'dailyExport'])->name('warehouse.daily-export');
        Route::get('warehouse/report', [StockReportController::class, 'overall'])->name('warehouse.report');
        Route::get('warehouse/report/export', [StockReportController::class, 'overallExport'])->name('warehouse.report-export');

        // WhatsApp integration page (the webhook itself lives in routes/webhooks.php)
        Route::get('whatsapp', [WhatsAppController::class, 'index'])->name('whatsapp.index');
        Route::post('whatsapp/test', [WhatsAppController::class, 'test'])->name('whatsapp.test');
        Route::post('whatsapp/messages/{message}/resolve', [WhatsAppController::class, 'resolve'])->name('whatsapp.resolve');

        // Messages from the contact form on the public website
        Route::get('contact-requests', [ContactRequestController::class, 'index'])->name('contact-requests.index');
        Route::post('contact-requests/{contactRequest}/done', [ContactRequestController::class, 'done'])->name('contact-requests.done');
        Route::post('contact-requests/{contactRequest}/reopen', [ContactRequestController::class, 'reopen'])->name('contact-requests.reopen');
    });

    // 5. Payment collection (accountant / Munshi). Customers are readable here so the
    //    cashier can look up who owes what.
    Route::middleware('allow:payments')->group(function () {
        Route::get('customers', [CustomerController::class, 'index'])->name('customers.index');
        Route::get('customers/{customer}', [CustomerController::class, 'show'])->name('customers.show');

        // The accountant's day: yesterday's deliveries customer by customer, what was
        // paid to the driver, what is still due, and everyone else who still owes.
        Route::get('collections', [CollectionController::class, 'index'])->name('collections.index');
        Route::get('collections/pdf', [CollectionController::class, 'pdf'])->name('collections.pdf');
        // The customer called: some birds were dead. They come off the bill of that delivery.
        Route::post('orders/{order}/dead', [OrderController::class, 'dead'])->name('orders.dead');

        Route::get('payments', [PaymentController::class, 'index'])->name('payments.index');
        Route::post('payments', [PaymentController::class, 'store'])->name('payments.store');
        // Every delivery with its payment status, and every payment received.
        Route::get('payments/bills', [PaymentController::class, 'bills'])->name('payments.bills');
        Route::get('payments/history', [PaymentController::class, 'history'])->name('payments.history');
        Route::get('payments/history/export', [PaymentController::class, 'export'])->name('payments.export');
        // One receipt: print it, and mark a cheque / transfer as received or bounced.
        Route::get('payments/receipts/{receipt}', [PaymentController::class, 'receipt'])->where('receipt', '[A-Za-z0-9-]+')->name('payments.receipt');
        Route::post('payments/receipts/{receipt}/clear', [PaymentController::class, 'clear'])->where('receipt', '[A-Za-z0-9-]+')->name('payments.clear');
        Route::post('payments/receipts/{receipt}/bounce', [PaymentController::class, 'bounce'])->where('receipt', '[A-Za-z0-9-]+')->name('payments.bounce');

        // Cash & bank: what each account has, every payment in and out, and moving money to the bank.
        Route::get('money', [MoneyController::class, 'index'])->name('money.index');
        Route::post('money/moves', [MoneyController::class, 'store'])->name('money.store');
        Route::post('money/balance', [MoneyController::class, 'balance'])->name('money.balance');

        // Business expenses, kept day by day (deleting one is for the owner only, below).
        Route::get('expenses', [ExpenseController::class, 'index'])->name('expenses.index');
        Route::get('expenses/create', [ExpenseController::class, 'create'])->name('expenses.create');
        Route::post('expenses', [ExpenseController::class, 'store'])->name('expenses.store');
        Route::get('expenses/{expense}/edit', [ExpenseController::class, 'edit'])->name('expenses.edit');
        Route::put('expenses/{expense}', [ExpenseController::class, 'update'])->name('expenses.update');
        Route::post('expenses/{expense}/pay', [ExpenseController::class, 'pay'])->name('expenses.pay');
    });

    Route::middleware('allow:reports')->group(function () {
        Route::get('reports', [ReportController::class, 'index'])->name('reports.index');
        Route::get('reports/export', [ReportController::class, 'export'])->name('reports.export');
        Route::get('reports/pdf', [ReportController::class, 'pdf'])->name('reports.pdf');
        Route::get('reports/summary', [SummaryReportController::class, 'index'])->name('reports.summary');
        // Day by day summary: one simple sheet per day, also as a PDF.
        Route::get('reports/day', [DaySheetController::class, 'index'])->name('reports.day');
        Route::get('reports/day/pdf', [DaySheetController::class, 'pdf'])->name('reports.day-pdf');
        // Vendor report: every pickup, payment and balance, vendor by vendor. Also as a PDF and for Excel.
        Route::get('reports/vendors', [VendorReportController::class, 'index'])->name('reports.vendors');
        Route::get('reports/vendors/pdf', [VendorReportController::class, 'pdf'])->name('reports.vendors-pdf');
        Route::get('reports/vendors/export', [VendorReportController::class, 'export'])->name('reports.vendors-export');
        // The same day in full detail: delivered (driver settlement) + received (account settlement) + profit.
        Route::get('reports/daily', [DaySummaryController::class, 'index'])->name('reports.daily');
        // Money in and out on one day: customers, previous cash, expenses, vendors, what remains.
        Route::get('reports/payments', [CashController::class, 'report'])->name('reports.payments');
        Route::get('reports/payments/pdf', [CashController::class, 'pdf'])->name('reports.payments-pdf');
        // Payments and summary: the day by day summary on top, the payments report below, in one report and one PDF.
        Route::get('reports/full-day', [FullDayReportController::class, 'index'])->name('reports.full-day');
        Route::get('reports/full-day/pdf', [FullDayReportController::class, 'pdf'])->name('reports.full-day-pdf');
        Route::get('reports/summary/export', [SummaryReportController::class, 'export'])->name('reports.summary-export');

        // End-of-day settlement: one page for the drivers, one for the accounts.
        // "Close the day": what is still open for a day, in order.
        Route::get('settlements/close', [SettlementController::class, 'close'])->name('settlements.close');
        // "Collect from customers" done although some paid only part (the rest stays owed), or open again.
        Route::post('settlements/collection/done', [SettlementController::class, 'collectionDone'])->name('settlements.collection.done');
        Route::post('settlements/collection/reopen', [SettlementController::class, 'collectionReopen'])->name('settlements.collection.reopen');
        Route::get('settlements/drivers', [SettlementController::class, 'drivers'])->name('settlements.drivers');
        Route::get('settlements/accounts', [SettlementController::class, 'accounts'])->name('settlements.accounts');
        // Every trip (one vehicle with all its drivers) for the chosen days.
        Route::get('settlements/trips', [SettlementController::class, 'trips'])->name('settlements.trips');
        // Previous cash, today's cash and total cash of a day typed in by hand (empty = calculated).
        Route::post('cash', [CashController::class, 'store'])->name('cash.store');
        Route::post('settlements/{kind}/settle', [SettlementController::class, 'settle'])->whereIn('kind', ['driver', 'account'])->name('settlements.settle');
        Route::post('settlements/{kind}/unsettle', [SettlementController::class, 'unsettle'])->whereIn('kind', ['driver', 'account'])->name('settlements.unsettle');
    });

    Route::middleware('allow:admin')->group(function () {
        Route::delete('payments/{payment}', [PaymentController::class, 'destroy'])->name('payments.destroy');
        Route::delete('vendor-payments/{payment}', [VendorPaymentController::class, 'destroy'])->name('vendor-payments.destroy');
        Route::delete('money/moves/{transfer}', [MoneyController::class, 'destroy'])->name('money.destroy');
        Route::delete('expenses/{expense}', [ExpenseController::class, 'destroy'])->name('expenses.destroy');

        Route::get('users', [UserController::class, 'index'])->name('users.index');
        Route::post('users', [UserController::class, 'store'])->name('users.store');
        Route::put('users/{user}', [UserController::class, 'update'])->name('users.update');

        Route::get('webhooks', [WebhookController::class, 'index'])->name('webhooks.index');
        Route::post('webhooks', [WebhookController::class, 'store'])->name('webhooks.store');
        Route::put('webhooks/{webhook}', [WebhookController::class, 'update'])->name('webhooks.update');
        Route::delete('webhooks/{webhook}', [WebhookController::class, 'destroy'])->name('webhooks.destroy');
        Route::post('webhooks/{webhook}/test', [WebhookController::class, 'test'])->name('webhooks.test');
        Route::post('webhook-deliveries/{delivery}/retry', [WebhookController::class, 'retry'])->name('webhooks.retry');

        // The keys that connect the WhatsApp page to Meta
        Route::post('whatsapp/connection', [WhatsAppController::class, 'connect'])->name('whatsapp.connect');
        Route::post('whatsapp/connection/check', [WhatsAppController::class, 'check'])->name('whatsapp.check');
        Route::post('whatsapp/connection/receive-here', [WhatsAppController::class, 'receiveHere'])->name('whatsapp.receive-here');
        Route::post('whatsapp/connection/remove', [WhatsAppController::class, 'disconnect'])->name('whatsapp.disconnect');

        Route::get('activity', [ActivityController::class, 'index'])->name('activity.index');

        // Backup & import: the work of each day in its own folder, and putting such folders into this system.
        Route::get('backup', [BackupController::class, 'index'])->name('backup.index');
        Route::post('backup', [BackupController::class, 'store'])->name('backup.store');
        Route::get('backup/download', [BackupController::class, 'download'])->name('backup.download');
        Route::post('backup/import', [BackupController::class, 'import'])->name('backup.import');
    });

    // The driver's own screen (same data and actions as the mobile API).
    Route::middleware('allow:driver,operations')->prefix('driver')->name('driver.')->group(function () {
        Route::get('/', [DriverController::class, 'index'])->name('index');
        Route::get('pdf', [DriverSheetController::class, 'mine'])->name('pdf');
        Route::post('pickups/{item}/collect', [DriverController::class, 'collect'])->name('collect');
        Route::post('pickups/{item}/guarantee', [DriverController::class, 'finishGuarantee'])->name('guarantee');
        Route::post('orders/{order}/start', [DriverController::class, 'start'])->name('start');
        Route::post('orders/{order}/deliver', [DriverController::class, 'deliver'])->name('deliver');
        Route::post('orders/{order}/fail', [DriverController::class, 'fail'])->name('fail');
        Route::post('transfers/{transfer}/receive', [DriverController::class, 'receiveTransfer'])->name('transfers.receive');
        Route::post('returns', [DriverController::class, 'storeReturn'])->name('returns.store');
        Route::post('trips/{trip}/unload', [DriverController::class, 'unload'])->name('trips.unload');
        Route::post('trips/{trip}/end', [DriverController::class, 'endTrip'])->name('trips.end');
    });
});

require __DIR__.'/settings.php';
