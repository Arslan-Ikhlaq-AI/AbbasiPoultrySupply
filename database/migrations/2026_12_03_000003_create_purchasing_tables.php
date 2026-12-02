<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // One plan per day: who we buy from and how much.
        Schema::create('purchase_plans', function (Blueprint $table) {
            $table->id();
            $table->date('plan_date')->unique();
            $table->string('status', 20)->default('draft'); // draft | confirmed
            $table->string('note', 500)->nullable();
            $table->foreignId('confirmed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('confirmed_at')->nullable();
            // When the plan was pushed to the drivers' mobile app.
            $table->timestamp('sent_at')->nullable();
            $table->timestamps();
        });

        // One line of the plan = one pickup from one vendor.
        Schema::create('purchase_plan_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('purchase_plan_id')->constrained()->cascadeOnDelete();
            $table->foreignId('vendor_id')->constrained()->restrictOnDelete();
            $table->string('poultry_type', 20);
            $table->decimal('quantity', 12, 2); // kg or pieces
            $table->decimal('rate', 10, 2)->nullable(); // per kg or per piece
            $table->foreignId('trip_id')->nullable()->constrained()->nullOnDelete();
            $table->string('status', 20)->default('pending'); // pending | collected | cancelled
            $table->decimal('collected_quantity', 12, 2)->nullable();
            $table->timestamp('collected_at')->nullable();
            $table->foreignId('collected_by')->nullable()->constrained('users')->nullOnDelete();
            $table->string('note', 500)->nullable();
            $table->timestamps();

            $table->index(['trip_id', 'status']);
        });

        // What was actually bought (the money we owe vendors comes from here).
        Schema::create('purchases', function (Blueprint $table) {
            $table->id();
            $table->foreignId('vendor_id')->constrained()->restrictOnDelete();
            $table->date('purchase_date');
            $table->string('poultry_type', 20);
            $table->decimal('quantity', 12, 2);
            $table->decimal('rate', 10, 2);
            $table->decimal('amount', 14, 2);
            $table->string('kind', 20)->default('daily'); // daily | stocking
            $table->foreignId('purchase_plan_item_id')->nullable()->unique()->constrained()->nullOnDelete();
            $table->foreignId('trip_id')->nullable()->constrained()->nullOnDelete();
            $table->string('note', 500)->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index('purchase_date');
            $table->index(['vendor_id', 'purchase_date']);
        });

        Schema::create('vendor_payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('vendor_id')->constrained()->restrictOnDelete();
            $table->decimal('amount', 14, 2);
            $table->date('paid_on');
            $table->string('method', 20)->default('cash');
            $table->string('note', 500)->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index('paid_on');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('vendor_payments');
        Schema::dropIfExists('purchases');
        Schema::dropIfExists('purchase_plan_items');
        Schema::dropIfExists('purchase_plans');
    }
};
