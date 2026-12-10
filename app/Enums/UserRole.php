<?php

namespace App\Enums;

enum UserRole: string
{
    /** Owner: everything, including staff accounts and integrations. */
    case Admin = 'admin';

    /** Office staff: rates, purchasing, orders, assignments, stock. */
    case Manager = 'manager';

    /**
     * Accountant (Munshi): the day after delivery, collects what customers
     * still owe, and sees the money reports.
     */
    case Accountant = 'accountant';

    /** Driver: only their own tasks, through the mobile app. */
    case Driver = 'driver';

    public function label(): string
    {
        return match ($this) {
            self::Admin => 'Owner / Admin',
            self::Manager => 'Manager',
            self::Accountant => 'Accountant (Munshi)',
            self::Driver => 'Driver',
        };
    }

    /**
     * What each role may do. Checked by the "can:" middleware and policies.
     *
     * @return list<string>
     */
    public function abilities(): array
    {
        return match ($this) {
            self::Admin => ['*'],
            self::Manager => ['office', 'operations', 'payments', 'reports'],
            self::Accountant => ['office', 'payments', 'reports'],
            self::Driver => ['driver'],
        };
    }

    public function can(string $ability): bool
    {
        $abilities = $this->abilities();

        return in_array('*', $abilities, true) || in_array($ability, $abilities, true);
    }

    /**
     * @return list<string>
     */
    public static function values(): array
    {
        return array_column(self::cases(), 'value');
    }
}
