<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

/**
 * The cashier (Munshi) is now called the accountant: same rights, plus the
 * daily collection screen as their home page.
 */
return new class extends Migration
{
    public function up(): void
    {
        DB::table('users')->where('role', 'cashier')->update(['role' => 'accountant']);
    }

    public function down(): void
    {
        DB::table('users')->where('role', 'accountant')->update(['role' => 'cashier']);
    }
};
