<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Poultry taken "on guarantee": the vendor's birds are weak or ill, so they say
 * "sell it, and pay me only for what you delivered". What died or was given
 * back is written on the pickup when the guarantee is finished; the purchase
 * (what the vendor is paid) is the rest.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('purchase_plan_items', function (Blueprint $table) {
            $table->boolean('on_guarantee')->default(false)->after('rate');
            // kg / pieces. Null until the guarantee is finished.
            $table->decimal('died_quantity', 12, 2)->nullable()->after('collected_quantity');
            $table->decimal('given_back_quantity', 12, 2)->nullable()->after('died_quantity');
            $table->timestamp('guarantee_finished_at')->nullable()->after('given_back_quantity');
        });
    }

    public function down(): void
    {
        Schema::table('purchase_plan_items', function (Blueprint $table) {
            $table->dropColumn(['on_guarantee', 'died_quantity', 'given_back_quantity', 'guarantee_finished_at']);
        });
    }
};
