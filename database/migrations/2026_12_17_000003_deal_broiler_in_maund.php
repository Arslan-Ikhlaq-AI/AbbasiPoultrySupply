<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * Broiler is dealt in maund (40 kg) only. Everything is still stored per kg, so:
 *   - rates keep 4 decimals: Rs 20,805 per maund is Rs 520.125 per kg, and two
 *     decimals turned it into Rs 20,805.20
 *   - a customer's usual broiler discount typed per kg becomes the same discount per maund
 */
return new class extends Migration
{
    /** Tables with a rate, and whether it may be empty. */
    private const RATES = [
        'daily_rates' => false,
        'selling_rates' => false,
        'purchase_plan_items' => true,
        'purchases' => false,
        'order_items' => true,
    ];

    public function up(): void
    {
        $this->rateDecimals(12, 4);

        DB::table('customers')->where('broiler_discount_unit', 'kg')->update([
            'broiler_discount' => DB::raw('broiler_discount * 40'),
            'broiler_discount_unit' => 'maund',
        ]);
    }

    public function down(): void
    {
        // Discounts stay per maund: the older code reads that unit too.
        $this->rateDecimals(10, 2);
    }

    private function rateDecimals(int $total, int $places): void
    {
        // SQLite keeps every decimal whatever the column says.
        if (DB::getDriverName() === 'sqlite') {
            return;
        }

        foreach (self::RATES as $name => $nullable) {
            Schema::table($name, function (Blueprint $table) use ($total, $places, $nullable) {
                $table->decimal('rate', $total, $places)->nullable($nullable)->change();
            });
        }
    }
};
