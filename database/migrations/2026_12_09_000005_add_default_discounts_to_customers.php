<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('customers', function (Blueprint $table) {
            // The customer's usual discount, filled into every new order (and changeable there).
            // Kept the way it was typed: broiler and breeder per kg or per maund, layer per piece.
            $table->decimal('broiler_discount', 10, 2)->default(0)->after('credit_limit');
            $table->string('broiler_discount_unit', 10)->default('kg')->after('broiler_discount');
            $table->decimal('breeder_discount', 10, 2)->default(0)->after('broiler_discount_unit');
            $table->string('breeder_discount_unit', 10)->default('kg')->after('breeder_discount');
            $table->decimal('layer_discount', 10, 2)->default(0)->after('breeder_discount_unit');
        });
    }

    public function down(): void
    {
        Schema::table('customers', function (Blueprint $table) {
            $table->dropColumn([
                'broiler_discount', 'broiler_discount_unit',
                'breeder_discount', 'breeder_discount_unit',
                'layer_discount',
            ]);
        });
    }
};
