<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // One customer order brought by several vehicles: each part is its own order,
        // and the parts after the first point to it.
        Schema::table('orders', function (Blueprint $table) {
            $table->foreignId('split_from_id')->nullable()->after('trip_id')->constrained('orders')->nullOnDelete();
        });

        // One driver came short, another one gives the rest: how much of an order is for whom.
        Schema::create('order_covers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('from_order_id')->constrained('orders')->cascadeOnDelete();
            $table->foreignId('to_order_id')->constrained('orders')->cascadeOnDelete();
            $table->string('poultry_type', 20);
            $table->decimal('quantity', 12, 2); // kg or pieces, already counted in the covering order's line
            // What moved between two bills typed by hand, to put it back when the delivery is corrected.
            $table->decimal('bill_from', 14, 2)->default(0);
            $table->decimal('bill_to', 14, 2)->default(0);
            $table->timestamps();
        });

        // Birds one vehicle carries for another: planned by the office, done when the other driver has them.
        Schema::create('trip_transfers', function (Blueprint $table) {
            $table->id();
            $table->foreignId('from_trip_id')->constrained('trips')->cascadeOnDelete();
            $table->foreignId('to_trip_id')->constrained('trips')->cascadeOnDelete();
            $table->foreignId('order_id')->nullable()->constrained()->nullOnDelete();
            $table->string('poultry_type', 20);
            $table->decimal('quantity', 12, 2); // planned
            $table->decimal('moved_quantity', 12, 2)->nullable(); // what was really taken
            $table->string('status', 20)->default('pending'); // pending | done | cancelled
            $table->string('note', 500)->nullable();
            $table->timestamp('done_at')->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('done_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['from_trip_id', 'status']);
            $table->index(['to_trip_id', 'status']);
        });

        Schema::table('stock_movements', function (Blueprint $table) {
            $table->foreignId('trip_transfer_id')->nullable()->after('order_item_id')->constrained()->cascadeOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('stock_movements', fn (Blueprint $table) => $table->dropConstrainedForeignId('trip_transfer_id'));
        Schema::dropIfExists('trip_transfers');
        Schema::dropIfExists('order_covers');
        Schema::table('orders', fn (Blueprint $table) => $table->dropConstrainedForeignId('split_from_id'));
    }
};
