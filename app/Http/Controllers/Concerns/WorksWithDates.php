<?php

namespace App\Http\Controllers\Concerns;

use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Throwable;

trait WorksWithDates
{
    /** A Y-m-d date from the query string, or today when it is missing or wrong. */
    protected function dateFrom(Request $request, string $key = 'date', ?string $default = null): string
    {
        $value = $request->query($key);

        if (is_string($value) && preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
            try {
                return Carbon::createFromFormat('Y-m-d', $value)->toDateString();
            } catch (Throwable) {
                // Fall through to the default.
            }
        }

        return $default ?? today()->toDateString();
    }

    /**
     * The props every "one day at a time" page needs.
     *
     * @return array{date: string, today: string, prevDate: string, nextDate: string}
     */
    protected function dateNav(string $date): array
    {
        $day = Carbon::parse($date);

        return [
            'date' => $date,
            'today' => today()->toDateString(),
            'prevDate' => $day->copy()->subDay()->toDateString(),
            'nextDate' => $day->copy()->addDay()->toDateString(),
        ];
    }
}
