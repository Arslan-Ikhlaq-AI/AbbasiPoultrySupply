<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            // admin | manager | accountant | driver (accountant was "cashier" before 2026-12-10)
            $table->string('role', 20)->default('manager')->after('email');
            $table->string('phone', 20)->nullable()->after('role');
            $table->boolean('is_active')->default(true)->after('phone');
        });

        // Accounts that existed before roles were added belong to the owner.
        DB::table('users')->update(['role' => 'admin']);

        Schema::table('vendors', function (Blueprint $table) {
            $table->string('kind', 20)->default('vendor')->after('name'); // vendor | broker
            // What we already owed this vendor when we started using the app.
            $table->decimal('opening_balance', 14, 2)->default(0)->after('notes');
        });

        Schema::table('daily_rates', function (Blueprint $table) {
            // broiler | layer | piece. The rate is per kg, or per piece for "piece".
            $table->string('poultry_type', 20)->default('broiler')->after('rate_date');
            // Ticked on the rates page: "we are buying from this vendor today".
            $table->boolean('is_selected')->default(false)->after('source');

            // Add the new index before dropping the old one: MySQL refuses to
            // drop an index the vendor_id foreign key still depends on.
            $table->unique(['vendor_id', 'rate_date', 'poultry_type']);
            $table->dropUnique(['vendor_id', 'rate_date']);
        });
    }

    public function down(): void
    {
        Schema::table('daily_rates', function (Blueprint $table) {
            $table->dropUnique(['vendor_id', 'rate_date', 'poultry_type']);
            $table->unique(['vendor_id', 'rate_date']);
            $table->dropColumn(['poultry_type', 'is_selected']);
        });

        Schema::table('vendors', function (Blueprint $table) {
            $table->dropColumn(['kind', 'opening_balance']);
        });

        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['role', 'phone', 'is_active']);
        });
    }
};
