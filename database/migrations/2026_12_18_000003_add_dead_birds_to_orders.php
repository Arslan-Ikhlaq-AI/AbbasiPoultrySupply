<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('order_items', function (Blueprint $table) {
            // Birds the customer found dead after the delivery, in kg / pieces (stored
            // like every quantity). The customer does not pay for them:
            // amount = (delivered_quantity - dead_quantity) x (rate - discount).
            $table->decimal('dead_quantity', 12, 2)->default(0)->after('delivered_quantity');
        });

        Schema::table('orders', function (Blueprint $table) {
            // What the customer said when they called, and when we wrote it down.
            $table->string('dead_note', 500)->nullable()->after('failure_reason');
            $table->timestamp('dead_reported_at')->nullable()->after('dead_note');
        });
    }

    public function down(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->dropColumn(['dead_note', 'dead_reported_at']);
        });

        Schema::table('order_items', function (Blueprint $table) {
            $table->dropColumn('dead_quantity');
        });
    }
};
