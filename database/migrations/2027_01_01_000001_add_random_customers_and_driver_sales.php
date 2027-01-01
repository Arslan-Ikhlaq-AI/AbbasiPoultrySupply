<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Drivers can sell on the way. Somebody who is not a regular customer is saved
 * as a random one, until the office unticks that.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('customers', function (Blueprint $table) {
            $table->boolean('is_random')->default(false);
        });

        Schema::table('orders', function (Blueprint $table) {
            // Made up by the driver's phone: the same sale sent twice is saved once.
            $table->string('client_ref', 64)->nullable()->unique();
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropUnique(['client_ref']);
            $table->dropColumn('client_ref');
        });

        Schema::table('customers', function (Blueprint $table) {
            $table->dropColumn('is_random');
        });
    }
};
