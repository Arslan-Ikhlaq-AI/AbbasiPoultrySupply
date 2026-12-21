<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * The previous amount: what the business already had when a day started. It is
 * worked out by itself (previous amount + the day's profit goes to the next
 * day). Only the days where a person said otherwise are kept here:
 *   previous_amounts              typed in by hand for the start of a day
 *   day_settlements.carry_amount  cash in hand when the accounts were settled,
 *                                 which the next day starts with
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('previous_amounts', function (Blueprint $table) {
            $table->id();
            $table->date('amount_date')->unique();
            $table->decimal('amount', 14, 2); // below zero = a loss carried over
            $table->string('note', 1000)->nullable();
            $table->foreignId('set_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('set_at');
            $table->timestamps();
        });

        Schema::table('day_settlements', function (Blueprint $table) {
            $table->decimal('carry_amount', 14, 2)->nullable()->after('cash_counted');
        });
    }

    public function down(): void
    {
        Schema::table('day_settlements', function (Blueprint $table) {
            $table->dropColumn('carry_amount');
        });

        Schema::dropIfExists('previous_amounts');
    }
};
