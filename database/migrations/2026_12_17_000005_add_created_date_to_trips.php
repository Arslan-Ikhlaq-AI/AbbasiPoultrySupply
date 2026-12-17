<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * A trip has two dates: created_date, the day it is made (the driver can start
 * collecting from the vendors), and trip_date, the day its orders are delivered.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('trips', function (Blueprint $table) {
            $table->date('created_date')->nullable()->after('trip_date')->index();
        });

        // Trips made before this: the day they were entered, but never after their delivery day.
        DB::table('trips')->update([
            'created_date' => DB::raw('CASE WHEN created_at IS NULL OR DATE(created_at) > trip_date THEN trip_date ELSE DATE(created_at) END'),
        ]);

        Schema::table('trips', function (Blueprint $table) {
            $table->date('created_date')->nullable(false)->change();
        });
    }

    public function down(): void
    {
        Schema::table('trips', function (Blueprint $table) {
            $table->dropIndex(['created_date']);
            $table->dropColumn('created_date');
        });
    }
};
