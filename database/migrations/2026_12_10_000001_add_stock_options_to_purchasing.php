<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Two stock details the office asked for:
 *   - a bulk purchase can arrive short (birds die on the way): the vendor is
 *     still paid for what was bought, the warehouse gets what arrived;
 *   - the daily plan can skip warehouse stock, use only part of it, or buy
 *     extra to fill the warehouse, per poultry type.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('purchases', function (Blueprint $table) {
            // What reached the warehouse; null = all of `quantity`.
            $table->decimal('received_quantity', 12, 2)->nullable()->after('quantity');
        });

        Schema::table('purchase_plans', function (Blueprint $table) {
            // {"broiler": {"mode": "auto|skip|custom", "use": 120, "extra": 200}, ...}
            $table->json('stock_options')->nullable()->after('note');
        });
    }

    public function down(): void
    {
        Schema::table('purchases', function (Blueprint $table) {
            $table->dropColumn('received_quantity');
        });

        Schema::table('purchase_plans', function (Blueprint $table) {
            $table->dropColumn('stock_options');
        });
    }
};
