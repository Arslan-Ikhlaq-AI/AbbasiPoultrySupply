<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    /** Every table that goes into a day backup. */
    private const TABLES = [
        'users', 'drivers', 'vendors', 'vehicles', 'customers', 'daily_rates', 'selling_rates', 'purchase_plans',
        'trips', 'purchase_plan_items', 'purchases', 'orders', 'order_items', 'order_covers', 'trip_transfers',
        'stock_movements', 'payments', 'vendor_payments', 'expenses', 'money_transfers', 'cash_entries',
        'day_settlements', 'contact_requests', 'activity_logs',
    ];

    public function up(): void
    {
        // Which rows this system has seen, and which of them were deleted since (and on what day).
        Schema::create('backup_rows', function (Blueprint $table) {
            $table->string('table_name', 40);
            $table->uuid('uuid');
            $table->date('deleted_on')->nullable()->index();
            $table->primary(['table_name', 'uuid']);
        });

        // Every backup made and every day imported, for the Backup & import page.
        Schema::create('backup_logs', function (Blueprint $table) {
            $table->id();
            $table->string('kind', 20); // backup | import
            $table->date('from_date')->nullable();
            $table->date('to_date')->nullable();
            $table->unsignedInteger('days')->default(0);
            $table->unsignedInteger('rows')->default(0);
            $table->string('note', 500)->nullable();
            $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamp('created_at')->nullable();
        });

        // One name for a row that is the same on the live site and on the local copy:
        // the row numbers can differ between the two, this never does.
        foreach (self::TABLES as $name) {
            Schema::table($name, function (Blueprint $table) {
                $table->uuid('uuid')->nullable()->unique();
            });

            // The query builder on purpose: updated_at must stay as it is.
            DB::table($name)->select('id')->orderBy('id')->chunkById(500, function ($rows) use ($name): void {
                foreach ($rows as $row) {
                    DB::table($name)->where('id', $row->id)->update(['uuid' => (string) Str::uuid()]);
                }
            });

            DB::table('backup_rows')->insertUsing(
                ['table_name', 'uuid'],
                DB::table($name)->selectRaw('?, uuid', [$name])->whereNotNull('uuid'),
            );
        }
    }

    public function down(): void
    {
        foreach (self::TABLES as $name) {
            Schema::table($name, function (Blueprint $table) use ($name) {
                $table->dropUnique($name.'_uuid_unique');
                $table->dropColumn('uuid');
            });
        }

        Schema::dropIfExists('backup_logs');
        Schema::dropIfExists('backup_rows');
    }
};
