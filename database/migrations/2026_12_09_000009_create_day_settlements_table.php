<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Closing the books for one day. There are two kinds:
 *   driver   what each driver collected, delivered and handed in
 *   account  everything that came in and went out that day
 *
 * The row stays when a day is unsettled (settled_at goes back to null), so
 * the amounts typed in last time are there to edit before settling again.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('day_settlements', function (Blueprint $table) {
            $table->id();
            $table->string('kind', 20); // driver | account
            $table->date('settlement_date');
            // What was counted: per driver for "driver" ({driver_id: amount}), the cash box for "account".
            $table->json('handovers')->nullable();
            $table->decimal('cash_counted', 14, 2)->nullable();
            $table->string('note', 1000)->nullable();
            // The report exactly as it was when settled.
            $table->json('snapshot')->nullable();
            $table->timestamp('settled_at')->nullable();
            $table->foreignId('settled_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('unsettled_at')->nullable();
            $table->foreignId('unsettled_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique(['kind', 'settlement_date']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('day_settlements');
    }
};
