<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * One vehicle may now go out with more than one driver on a day: the first
 * driver collects and delivers part of the work, then hands the vehicle (and
 * what is left on it) to the next driver. Each driver keeps their own trip;
 * "shift" says in which order they had the vehicle.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('trips', function (Blueprint $table) {
            // 1 = first driver on this vehicle that day, 2 = the one who took it over, ...
            $table->unsignedTinyInteger('shift')->default(1)->after('vehicle_id');
            // Added before the unique index goes, so the vehicle foreign key always has an index.
            $table->index(['trip_date', 'vehicle_id', 'shift']);
        });

        Schema::table('trips', function (Blueprint $table) {
            $table->dropUnique(['trip_date', 'vehicle_id']);
        });
    }

    public function down(): void
    {
        Schema::table('trips', function (Blueprint $table) {
            $table->unique(['trip_date', 'vehicle_id']);
        });

        Schema::table('trips', function (Blueprint $table) {
            $table->dropIndex(['trip_date', 'vehicle_id', 'shift']);
            $table->dropColumn('shift');
        });
    }
};
