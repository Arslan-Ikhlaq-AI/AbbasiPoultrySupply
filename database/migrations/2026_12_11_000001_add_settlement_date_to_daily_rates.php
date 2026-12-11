<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * A vendor's rate has two dates: rate_date, the day the vendor gave it, and
 * settlement_date, the day we buy at that rate (normally the next day). The
 * purchase plan and every report go by the settlement date.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('daily_rates', function (Blueprint $table) {
            $table->date('settlement_date')->nullable()->after('rate_date');
        });

        // Until now the rate date was the buying day, so old rates settle on it:
        // purchase plans and reports already made keep their rates.
        DB::table('daily_rates')->update(['settlement_date' => DB::raw('rate_date')]);

        Schema::table('daily_rates', function (Blueprint $table) {
            $table->date('settlement_date')->nullable(false)->change();

            // One rate per vendor, type and settlement day. Add the new index before
            // dropping the old one: MySQL refuses to drop an index the vendor_id
            // foreign key still depends on.
            $table->unique(['vendor_id', 'settlement_date', 'poultry_type']);
            $table->dropUnique(['vendor_id', 'rate_date', 'poultry_type']);
            $table->index('settlement_date');
        });
    }

    public function down(): void
    {
        Schema::table('daily_rates', function (Blueprint $table) {
            $table->unique(['vendor_id', 'rate_date', 'poultry_type']);
            $table->dropUnique(['vendor_id', 'settlement_date', 'poultry_type']);
            $table->dropIndex(['settlement_date']);
            $table->dropColumn('settlement_date');
        });
    }
};
