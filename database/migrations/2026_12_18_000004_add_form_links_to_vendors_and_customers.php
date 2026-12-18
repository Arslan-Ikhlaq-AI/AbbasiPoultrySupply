<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

/*
| Every vendor and customer gets their own form link, opened without logging in:
|   vendors    /rate/{token}   send the day's rate and the farm
|   customers  /order/{token}  place an order for a day they choose
| Whoever has the link can use it, so the token is long and random, and the
| office can make a new one when a link is shared by mistake.
*/
return new class extends Migration
{
    public function up(): void
    {
        foreach (['vendors', 'customers'] as $table) {
            Schema::table($table, function (Blueprint $blueprint) {
                $blueprint->string('form_token', 40)->nullable()->unique();
            });

            DB::table($table)->whereNull('form_token')->orderBy('id')->each(function (object $row) use ($table): void {
                DB::table($table)->where('id', $row->id)->update(['form_token' => Str::random(32)]);
            });
        }
    }

    public function down(): void
    {
        foreach (['vendors', 'customers'] as $table) {
            Schema::table($table, function (Blueprint $blueprint) {
                $blueprint->dropUnique(['form_token']);
                $blueprint->dropColumn('form_token');
            });
        }
    }
};
