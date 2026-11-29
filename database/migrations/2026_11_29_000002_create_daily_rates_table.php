<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('daily_rates', function (Blueprint $table) {
            $table->id();
            $table->foreignId('vendor_id')->constrained()->cascadeOnDelete();
            $table->date('rate_date');
            $table->decimal('rate', 10, 2); // Rs per kg
            $table->unsignedInteger('quantity')->nullable(); // birds available
            $table->string('note', 500)->nullable();
            $table->string('source', 20)->default('manual'); // manual | whatsapp
            $table->foreignId('recorded_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            // One rate per vendor per day; a newer entry replaces the old one.
            $table->unique(['vendor_id', 'rate_date']);
            $table->index('rate_date');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('daily_rates');
    }
};
