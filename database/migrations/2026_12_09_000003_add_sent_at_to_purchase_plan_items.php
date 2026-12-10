<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * "Sent to the driver" moves from the plan to each pickup, so a vendor added
 * after the plan went out can be sent on its own, and nothing already sent
 * disappears from the driver's app.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('purchase_plan_items', function (Blueprint $table) {
            $table->timestamp('sent_at')->nullable()->after('trip_id');
        });

        // Pickups of plans already sent were already on the drivers' phones.
        DB::table('purchase_plan_items')
            ->whereNotNull('trip_id')
            ->whereIn('purchase_plan_id', DB::table('purchase_plans')->whereNotNull('sent_at')->select('id'))
            ->update([
                'sent_at' => DB::raw('(select sent_at from purchase_plans where purchase_plans.id = purchase_plan_items.purchase_plan_id)'),
            ]);
    }

    public function down(): void
    {
        Schema::table('purchase_plan_items', function (Blueprint $table) {
            $table->dropColumn('sent_at');
        });
    }
};
