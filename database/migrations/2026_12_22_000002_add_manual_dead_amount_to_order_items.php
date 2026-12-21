<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('order_items', function (Blueprint $table) {
            // Money taken off for the dead birds, typed by hand. Null = dead quantity x rate.
            $table->decimal('manual_dead_amount', 14, 2)->nullable()->after('dead_quantity');
        });
    }

    public function down(): void
    {
        Schema::table('order_items', function (Blueprint $table) {
            $table->dropColumn('manual_dead_amount');
        });
    }
};
