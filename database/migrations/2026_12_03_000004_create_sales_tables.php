<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('orders', function (Blueprint $table) {
            $table->id();
            $table->foreignId('customer_id')->constrained()->restrictOnDelete();
            $table->date('delivery_date');
            $table->string('status', 30)->default('pending');
            $table->string('source', 20)->default('manual'); // manual | whatsapp
            $table->foreignId('trip_id')->nullable()->constrained()->nullOnDelete();
            // When the order was pushed to the driver's mobile app.
            $table->timestamp('sent_at')->nullable();
            $table->timestamp('delivered_at')->nullable();
            // Billed amount: what was actually delivered x rate. 0 until delivered.
            $table->decimal('total_amount', 14, 2)->default(0);
            $table->decimal('paid_amount', 14, 2)->default(0);
            $table->string('note', 500)->nullable();
            $table->string('failure_reason', 500)->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index('delivery_date');
            $table->index(['customer_id', 'delivery_date']);
            $table->index(['trip_id', 'status']);
        });

        Schema::create('order_items', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->constrained()->cascadeOnDelete();
            $table->string('poultry_type', 20);
            $table->decimal('quantity', 12, 2); // ordered, in kg or pieces
            $table->decimal('rate', 10, 2)->nullable(); // selling rate per kg or piece
            $table->decimal('delivered_quantity', 12, 2)->nullable();
            $table->decimal('amount', 14, 2)->default(0); // delivered_quantity x rate
            $table->timestamps();
        });

        // Money received from customers. One row per order it pays off.
        Schema::create('payments', function (Blueprint $table) {
            $table->id();
            $table->foreignId('customer_id')->constrained()->restrictOnDelete();
            // Null = paid against the opening balance, or kept as advance.
            $table->foreignId('order_id')->nullable()->constrained()->nullOnDelete();
            $table->decimal('amount', 14, 2);
            $table->date('paid_on');
            $table->string('method', 20)->default('cash');
            $table->string('source', 20)->default('collection'); // delivery | collection
            // What was still owed (on the order, or opening balance) before and after.
            $table->decimal('balance_before', 14, 2)->default(0);
            $table->decimal('balance_after', 14, 2)->default(0);
            // Rows created by one collection share the same receipt.
            $table->string('receipt', 40)->index();
            $table->string('note', 500)->nullable();
            $table->foreignId('collected_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index('paid_on');
            $table->index(['customer_id', 'paid_on']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payments');
        Schema::dropIfExists('order_items');
        Schema::dropIfExists('orders');
    }
};
