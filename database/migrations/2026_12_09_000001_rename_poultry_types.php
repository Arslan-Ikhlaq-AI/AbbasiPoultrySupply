<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * The poultry types were named wrongly at first:
 *   "layer" (sold per kg)    is really breeder
 *   "piece" (sold per piece) is really layer
 *
 * The old "layer" rows are renamed first, so no "layer" row is left when the
 * old "piece" rows take that name (the unique keys never see two of a kind).
 */
return new class extends Migration
{
    private const TABLES = [
        'daily_rates',
        'selling_rates',
        'purchase_plan_items',
        'purchases',
        'order_items',
        'stock_movements',
    ];

    public function up(): void
    {
        $this->rename('layer', 'breeder');
        $this->rename('piece', 'layer');
    }

    public function down(): void
    {
        $this->rename('layer', 'piece');
        $this->rename('breeder', 'layer');
    }

    private function rename(string $from, string $to): void
    {
        DB::transaction(function () use ($from, $to): void {
            foreach (self::TABLES as $table) {
                if (Schema::hasTable($table)) {
                    DB::table($table)->where('poultry_type', $from)->update(['poultry_type' => $to]);
                }
            }
        });
    }
};
