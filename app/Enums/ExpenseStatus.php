<?php

namespace App\Enums;

/** How much of an expense has been paid. Worked out from the amounts, never typed in. */
enum ExpenseStatus: string
{
    case Paid = 'paid';
    case Partial = 'partial';
    case Unpaid = 'unpaid';

    public function label(): string
    {
        return match ($this) {
            self::Paid => 'Fully paid',
            self::Partial => 'Half paid',
            self::Unpaid => 'Unpaid',
        };
    }

    public static function for(float $amount, float $paid): self
    {
        return match (true) {
            $paid <= 0 => self::Unpaid,
            $paid >= $amount => self::Paid,
            default => self::Partial,
        };
    }

    /**
     * @return list<string>
     */
    public static function values(): array
    {
        return array_column(self::cases(), 'value');
    }
}
