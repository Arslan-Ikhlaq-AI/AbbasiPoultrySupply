<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The guarantee claim, typed by hand: besides what died and went back also what
 * was delivered, what was kept in our warehouse, and the amount agreed with the
 * vendor when it is not simply quantity x rate.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('purchase_plan_items', function (Blueprint $table) {
            // kg / pieces. Null = the rest of what was collected.
            $table->decimal('delivered_quantity', 12, 2)->nullable()->after('collected_quantity');
            $table->decimal('warehouse_quantity', 12, 2)->nullable()->after('delivered_quantity');
            // Null = quantity x rate.
            $table->decimal('agreed_amount', 14, 2)->nullable()->after('given_back_quantity');
        });
    }

    public function down(): void
    {
        Schema::table('purchase_plan_items', function (Blueprint $table) {
            $table->dropColumn(['delivered_quantity', 'warehouse_quantity', 'agreed_amount']);
        });
    }
};
