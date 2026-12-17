<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Deliveries follow a route. Each customer has a place on the usual route;
 * each trip keeps its own copy of it as a stop number on every order, so
 * changing one trip (or the usual route later on) does not touch the others.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('customers', function (Blueprint $table) {
            // 1 = visited first. Null = not put on the route yet.
            $table->unsignedInteger('route_position')->nullable()->after('area')->index();
        });

        Schema::table('orders', function (Blueprint $table) {
            // This order's place on its trip: 1, 2, 3... Null = not on a trip.
            $table->unsignedInteger('stop_number')->nullable()->after('trip_id');
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropColumn('stop_number');
        });

        Schema::table('customers', function (Blueprint $table) {
            $table->dropIndex(['route_position']);
            $table->dropColumn('route_position');
        });
    }
};
