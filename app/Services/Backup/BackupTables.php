<?php

namespace App\Services\Backup;

/**
 * What goes into a day backup, and how the tables hang together.
 *
 * Every row has a `uuid` that is the same on the live site and on the local
 * copy. The row numbers (`id`) can differ between the two, so in a backup file
 * a row points to another row by its uuid, never by its number.
 */
final class BackupTables
{
    /** The backup files this code writes and reads. */
    public const FORMAT = 1;

    /**
     * The tables, parents first (the order they are imported in).
     *
     *   refs     column => the table it points to
     *   natural  columns that are unique together: a row with the same values is the same row,
     *            even when it was made on both sides (the plan of one day, a customer's number)
     *   skip     columns that stay where they are (login secrets)
     *   keyed    JSON column whose keys are row numbers of another table
     *
     * @var array<string, array{refs: array<string, string>, natural?: list<string>, skip?: list<string>, keyed?: array<string, string>}>
     */
    public const TABLES = [
        'users' => [
            'refs' => [],
            'natural' => ['email'],
            'skip' => ['remember_token', 'two_factor_secret', 'two_factor_recovery_codes', 'two_factor_confirmed_at'],
        ],
        'drivers' => ['refs' => ['user_id' => 'users'], 'natural' => ['phone']],
        'vendors' => ['refs' => [], 'natural' => ['phone']],
        'vehicles' => ['refs' => [], 'natural' => ['plate_number']],
        'customers' => ['refs' => ['usual_driver_id' => 'drivers'], 'natural' => ['phone']],
        'daily_rates' => [
            'refs' => ['vendor_id' => 'vendors', 'recorded_by' => 'users'],
            'natural' => ['vendor_id', 'settlement_date', 'poultry_type'],
        ],
        'selling_rates' => ['refs' => ['set_by' => 'users'], 'natural' => ['rate_date', 'poultry_type']],
        'purchase_plans' => ['refs' => ['confirmed_by' => 'users'], 'natural' => ['plan_date']],
        'trips' => [
            'refs' => ['driver_id' => 'drivers', 'vehicle_id' => 'vehicles', 'created_by' => 'users'],
            'natural' => ['trip_date', 'driver_id'],
        ],
        'purchase_plan_items' => [
            'refs' => ['purchase_plan_id' => 'purchase_plans', 'vendor_id' => 'vendors', 'trip_id' => 'trips', 'collected_by' => 'users'],
        ],
        'purchases' => [
            'refs' => ['vendor_id' => 'vendors', 'purchase_plan_item_id' => 'purchase_plan_items', 'trip_id' => 'trips', 'created_by' => 'users'],
            'natural' => ['purchase_plan_item_id'],
        ],
        'orders' => [
            'refs' => ['customer_id' => 'customers', 'trip_id' => 'trips', 'created_by' => 'users', 'split_from_id' => 'orders'],
            'natural' => ['client_ref'],
        ],
        'order_items' => ['refs' => ['order_id' => 'orders']],
        'order_covers' => ['refs' => ['from_order_id' => 'orders', 'to_order_id' => 'orders']],
        'trip_transfers' => [
            'refs' => ['from_trip_id' => 'trips', 'to_trip_id' => 'trips', 'order_id' => 'orders', 'created_by' => 'users', 'done_by' => 'users'],
        ],
        'stock_movements' => [
            'refs' => [
                'trip_id' => 'trips', 'purchase_id' => 'purchases', 'order_item_id' => 'order_items',
                'trip_transfer_id' => 'trip_transfers', 'created_by' => 'users',
            ],
        ],
        'payments' => ['refs' => ['customer_id' => 'customers', 'order_id' => 'orders', 'collected_by' => 'users']],
        'vendor_payments' => ['refs' => ['vendor_id' => 'vendors', 'created_by' => 'users']],
        'expenses' => ['refs' => ['driver_id' => 'drivers', 'created_by' => 'users']],
        'money_transfers' => ['refs' => ['created_by' => 'users']],
        'cash_entries' => ['refs' => ['set_by' => 'users'], 'natural' => ['amount_date', 'kind']],
        'day_settlements' => [
            'refs' => ['settled_by' => 'users', 'unsettled_by' => 'users'],
            'natural' => ['kind', 'settlement_date'],
            // Driver number => cash handed in.
            'keyed' => ['handovers' => 'drivers'],
        ],
        'contact_requests' => ['refs' => ['done_by' => 'users']],
        // subject_type + subject_id point to a row of any table above.
        'activity_logs' => ['refs' => ['user_id' => 'users']],
    ];

    /**
     * Tables that are left out on purpose: logins and devices, the plumbing of
     * the framework, and the links to WhatsApp and other systems (those belong
     * to the live site only).
     *
     * @var list<string>
     */
    public const NOT_BACKED_UP = [
        'app_settings', 'backup_logs', 'backup_rows', 'cache', 'cache_locks', 'failed_jobs', 'job_batches', 'jobs',
        'migrations', 'passkeys', 'password_reset_tokens', 'personal_access_tokens', 'sessions',
        'webhook_deliveries', 'webhook_endpoints', 'whatsapp_messages',
    ];

    /** @return list<string> */
    public static function names(): array
    {
        return array_keys(self::TABLES);
    }

    public static function has(string $table): bool
    {
        return isset(self::TABLES[$table]);
    }

    /** @return array<string, string> */
    public static function refs(string $table): array
    {
        return self::TABLES[$table]['refs'];
    }

    /** @return list<string> */
    public static function natural(string $table): array
    {
        return self::TABLES[$table]['natural'] ?? [];
    }

    /** @return list<string> */
    public static function skipped(string $table): array
    {
        return self::TABLES[$table]['skip'] ?? [];
    }

    /** @return array<string, string> */
    public static function keyed(string $table): array
    {
        return self::TABLES[$table]['keyed'] ?? [];
    }

    /** The table a model class ("App\Models\Order") keeps its rows in, when it is backed up. */
    public static function tableOf(?string $modelClass): ?string
    {
        if ($modelClass === null || ! class_exists($modelClass)) {
            return null;
        }

        $table = (new $modelClass)->getTable();

        return self::has($table) ? $table : null;
    }

    /** What the tables are called for the people who use the system. */
    public static function label(string $table): string
    {
        return match ($table) {
            'users' => 'Staff logins',
            'drivers' => 'Drivers',
            'vendors' => 'Vendors',
            'vehicles' => 'Vehicles',
            'customers' => 'Customers',
            'daily_rates' => 'Vendor rates',
            'selling_rates' => 'Selling rates',
            'purchase_plans' => 'Purchase plans',
            'trips' => 'Trips',
            'purchase_plan_items' => 'Vendor pickups',
            'purchases' => 'Purchases',
            'orders' => 'Orders',
            'order_items' => 'Order lines',
            'order_covers' => 'Orders covered by another vehicle',
            'trip_transfers' => 'Vehicle to vehicle',
            'stock_movements' => 'Stock movements',
            'payments' => 'Customer payments',
            'vendor_payments' => 'Vendor payments',
            'expenses' => 'Expenses',
            'money_transfers' => 'Cash & bank moves',
            'cash_entries' => 'Cash in hand',
            'day_settlements' => 'Days closed',
            'contact_requests' => 'Website messages',
            'activity_logs' => 'Activity log',
            default => $table,
        };
    }
}
