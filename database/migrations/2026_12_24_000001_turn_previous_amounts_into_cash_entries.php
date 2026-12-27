<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * The cash of a day: previous cash + today's cash = total cash. All three are
 * worked out by themselves, and each can be typed in by hand. The amounts
 * typed in until now were all "previous".
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('previous_amounts', function (Blueprint $table) {
            $table->dropUnique('previous_amounts_amount_date_unique');
        });

        Schema::rename('previous_amounts', 'cash_entries');

        Schema::table('cash_entries', function (Blueprint $table) {
            $table->string('kind', 20)->default('previous')->after('amount_date'); // previous | today | total
            $table->unique(['amount_date', 'kind']);
        });
    }

    public function down(): void
    {
        DB::table('cash_entries')->where('kind', '!=', 'previous')->delete();

        Schema::table('cash_entries', function (Blueprint $table) {
            $table->dropUnique(['amount_date', 'kind']);
            $table->dropColumn('kind');
        });

        Schema::rename('cash_entries', 'previous_amounts');

        Schema::table('previous_amounts', function (Blueprint $table) {
            $table->unique('amount_date');
        });
    }
};
