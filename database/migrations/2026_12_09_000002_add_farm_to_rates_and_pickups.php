<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The farm a vendor or broker sends us to: on the day's rate, and copied onto
 * the pickup so the driver sees where to collect the birds.
 */
return new class extends Migration
{
    public function up(): void
    {
        foreach (['daily_rates', 'purchase_plan_items'] as $table) {
            Schema::table($table, function (Blueprint $table) {
                $table->string('farm_name', 120)->nullable();
                $table->string('farm_address', 255)->nullable();
                $table->string('farm_phone', 30)->nullable();
            });
        }
    }

    public function down(): void
    {
        foreach (['daily_rates', 'purchase_plan_items'] as $table) {
            Schema::table($table, function (Blueprint $table) {
                $table->dropColumn(['farm_name', 'farm_address', 'farm_phone']);
            });
        }
    }
};
