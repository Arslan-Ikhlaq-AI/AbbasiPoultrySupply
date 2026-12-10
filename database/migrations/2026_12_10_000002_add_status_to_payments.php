<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Payment status and references:
 *   - a customer payment is received (cleared), waiting to clear (a cheque or
 *     bank transfer not in the account yet) or bounced. Bounced money no
 *     longer counts, so the customer owes it again;
 *   - both customer and vendor payments can carry a reference: the cheque
 *     number, bank transaction id or JazzCash / Easypaisa id.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->string('status', 20)->default('cleared')->after('source');
            $table->string('reference', 100)->nullable()->after('status');
            $table->date('cleared_on')->nullable()->after('reference');
            $table->date('bounced_on')->nullable()->after('cleared_on');
            // Why it bounced ("Insufficient funds").
            $table->string('status_note', 255)->nullable()->after('bounced_on');

            $table->index('status');
        });

        Schema::table('vendor_payments', function (Blueprint $table) {
            $table->string('reference', 100)->nullable()->after('method');
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->dropIndex(['status']);
            $table->dropColumn(['status', 'reference', 'cleared_on', 'bounced_on', 'status_note']);
        });

        Schema::table('vendor_payments', function (Blueprint $table) {
            $table->dropColumn('reference');
        });
    }
};
