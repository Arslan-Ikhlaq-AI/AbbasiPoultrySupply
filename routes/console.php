<?php

use Illuminate\Foundation\Inspiring;
use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\Schedule;

Artisan::command('inspire', function () {
    $this->comment(Inspiring::quote());
})->purpose('Display an inspiring quote');

/*
| Scheduled jobs. On the server, add one cron line so they run:
|   * * * * * cd /path/to/app && php artisan schedule:run >> /dev/null 2>&1
*/
Schedule::command('app:backup')->dailyAt('02:00');
Schedule::command('webhooks:retry')->everyFiveMinutes()->withoutOverlapping();

// The local (offline) copy saves the work of the day into the backup folder by itself.
if (config('backup.local')) {
    Schedule::command('backup:days')->cron('*/'.min(59, (int) config('backup.every_minutes')).' * * * *')->withoutOverlapping();
}
