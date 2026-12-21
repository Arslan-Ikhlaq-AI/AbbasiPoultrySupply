<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * How many kg of broiler a customer gets for a maund: 38 for most, 37, 37.5 or
 * 39 for some. Each order line keeps its own copy, so it can be changed for one
 * order and a later change on the customer leaves old orders as they were.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('customers', function (Blueprint $table) {
            $table->decimal('broiler_kg_per_maund', 5, 2)->default(38)->after('layer_discount');
        });

        Schema::table('order_items', function (Blueprint $table) {
            $table->decimal('kg_per_maund', 5, 2)->default(38)->after('quantity');
        });
    }

    public function down(): void
    {
        Schema::table('customers', fn (Blueprint $table) => $table->dropColumn('broiler_kg_per_maund'));
        Schema::table('order_items', fn (Blueprint $table) => $table->dropColumn('kg_per_maund'));
    }
};
