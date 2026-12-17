<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * "End trip": the driver (or the office) says the trip is finished and settled,
 * and it leaves the driver's app. Not the same as "completed", which the app
 * works out by itself after the last delivery.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('trips', function (Blueprint $table) {
            $table->timestamp('ended_at')->nullable()->after('completed_at');
        });

        // Finished trips of earlier days: nobody has to go back and end them.
        DB::table('trips')
            ->where('status', 'completed')
            ->where('trip_date', '<', today()->toDateString())
            ->update(['ended_at' => DB::raw('COALESCE(completed_at, updated_at)')]);
    }

    public function down(): void
    {
        Schema::table('trips', function (Blueprint $table) {
            $table->dropColumn('ended_at');
        });
    }
};
