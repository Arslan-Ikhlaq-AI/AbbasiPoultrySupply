<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * Giving work to a driver now puts it on their phone: the "Confirm plan" and
 * "Send to driver app" buttons are gone. Work that was given before this change
 * but not sent yet would wait for a button that no longer exists, so it goes
 * out now: orders that have been checked, and pickups that have a rate, on
 * every trip that has not ended. (The driver's app shows a trip by its dates,
 * so a trip of an earlier day does not pop up on a phone; the office just
 * sees one clear state: what is on a trip is with the driver.)
 */
return new class extends Migration
{
    public function up(): void
    {
        $now = now();

        $running = DB::table('trips')->whereNull('ended_at')->select('id');

        $orders = DB::table('orders')
            ->whereIn('status', ['pending', 'collected', 'in_transit'])
            ->whereNull('sent_at')
            ->whereIn('trip_id', $running);

        $pickups = DB::table('purchase_plan_items')
            ->where('status', 'pending')
            ->whereNull('sent_at')
            ->whereNotNull('rate')
            ->whereIn('trip_id', $running);

        $tripIds = (clone $orders)->pluck('trip_id')->merge((clone $pickups)->pluck('trip_id'))->unique()->values();
        $planIds = (clone $pickups)->pluck('purchase_plan_id')->unique()->values();

        $orders->update(['sent_at' => $now]);
        $pickups->update(['sent_at' => $now]);

        // A plan with a pickup on a driver's phone counts as confirmed and sent.
        DB::table('purchase_plans')->whereIn('id', $planIds)->update(['sent_at' => $now]);
        DB::table('purchase_plans')->whereIn('id', $planIds)->where('status', 'draft')->update(['status' => 'confirmed', 'confirmed_at' => $now]);

        DB::table('trips')->whereIn('id', $tripIds)->where('status', 'planned')->update(['status' => 'dispatched', 'dispatched_at' => $now]);
    }

    public function down(): void
    {
        // Nothing to undo: which of them had been waiting is not kept.
    }
};
