<?php

use App\Http\Controllers\DailyRateController;
use App\Http\Controllers\DashboardController;
use App\Http\Controllers\VendorController;
use App\Http\Controllers\WhatsAppController;
use Illuminate\Support\Facades\Route;

// The app has no public landing page: guests are sent on to the login screen.
Route::redirect('/', '/dashboard')->name('home');

Route::middleware(['auth', 'verified'])->group(function () {
    Route::get('dashboard', DashboardController::class)->name('dashboard');

    // Purchasing
    Route::resource('vendors', VendorController::class)->only(['index', 'store', 'update', 'destroy']);

    Route::get('rates', [DailyRateController::class, 'index'])->name('rates.index');
    Route::post('rates', [DailyRateController::class, 'store'])->name('rates.store');
    Route::delete('rates/{rate}', [DailyRateController::class, 'destroy'])->name('rates.destroy');

    // WhatsApp integration page (the webhook itself lives in routes/webhooks.php)
    Route::get('whatsapp', [WhatsAppController::class, 'index'])->name('whatsapp.index');
    Route::post('whatsapp/test', [WhatsAppController::class, 'test'])->name('whatsapp.test');
});

require __DIR__.'/settings.php';
