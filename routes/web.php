<?php

use App\Http\Controllers\DashboardController;
use Illuminate\Support\Facades\Route;

// The app has no public landing page: guests are sent on to the login screen.
Route::redirect('/', '/dashboard')->name('home');

Route::middleware(['auth', 'verified'])->group(function () {
    Route::get('dashboard', DashboardController::class)->name('dashboard');
});

require __DIR__.'/settings.php';
