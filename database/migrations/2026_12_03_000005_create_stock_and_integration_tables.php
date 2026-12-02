<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Every change to stock. Balance = sum of the *_change columns.
        Schema::create('stock_movements', function (Blueprint $table) {
            $table->id();
            $table->date('movement_date');
            $table->string('poultry_type', 20);
            $table->string('type', 20);
            $table->decimal('quantity', 12, 2); // always positive, for display
            $table->decimal('warehouse_change', 12, 2)->default(0);
            $table->decimal('vehicle_change', 12, 2)->default(0);
            $table->foreignId('trip_id')->nullable()->constrained()->nullOnDelete();
            $table->foreignId('purchase_id')->nullable()->constrained()->cascadeOnDelete();
            $table->foreignId('order_item_id')->nullable()->constrained()->cascadeOnDelete();
            $table->string('reason', 500)->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->index(['poultry_type', 'movement_date']);
            $table->index('movement_date');
        });

        // Outside systems that want to be told when something happens.
        Schema::create('webhook_endpoints', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('url', 2000);
            $table->string('secret', 100);
            $table->json('events')->nullable(); // null = every event
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('webhook_deliveries', function (Blueprint $table) {
            $table->id();
            $table->foreignId('webhook_endpoint_id')->constrained()->cascadeOnDelete();
            $table->uuid('event_id');
            $table->string('event', 60);
            $table->json('payload');
            $table->string('status', 20)->default('pending'); // pending | delivered | failed
            $table->unsignedSmallInteger('attempts')->default(0);
            $table->unsignedSmallInteger('response_status')->nullable();
            $table->string('response_body', 1000)->nullable();
            $table->timestamp('delivered_at')->nullable();
            $table->timestamps();

            $table->index(['webhook_endpoint_id', 'created_at']);
        });

        // Who did what (audit log).
        Schema::create('activity_logs', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->string('action', 60);
            $table->nullableMorphs('subject');
            $table->string('description', 500);
            $table->json('properties')->nullable();
            $table->timestamp('created_at')->nullable()->index();
        });

        Schema::table('whatsapp_messages', function (Blueprint $table) {
            $table->string('kind', 20)->nullable()->after('source'); // rate | order
            $table->foreignId('customer_id')->nullable()->after('vendor_id')->constrained()->nullOnDelete();
            $table->foreignId('order_id')->nullable()->after('daily_rate_id')->constrained()->nullOnDelete();
            // Set when a person has dealt with a message that needed checking.
            $table->timestamp('resolved_at')->nullable()->after('received_at');
        });
    }

    public function down(): void
    {
        Schema::table('whatsapp_messages', function (Blueprint $table) {
            $table->dropConstrainedForeignId('customer_id');
            $table->dropConstrainedForeignId('order_id');
            $table->dropColumn(['kind', 'resolved_at']);
        });

        Schema::dropIfExists('activity_logs');
        Schema::dropIfExists('webhook_deliveries');
        Schema::dropIfExists('webhook_endpoints');
        Schema::dropIfExists('stock_movements');
    }
};
