<?php

namespace App\Enums;

/** Where our money is kept. The bank is the base: the others are moved into it. */
enum MoneyAccount: string
{
    case Cash = 'cash';
    case Easypaisa = 'easypaisa';
    case JazzCash = 'jazzcash';

    /** Payments saved before Easypaisa and JazzCash were two choices, or by an old driver app. */
    case Mobile = 'online';

    case Bank = 'bank';

    public function label(): string
    {
        return match ($this) {
            self::Cash => 'Cash',
            self::Easypaisa => 'Easypaisa',
            self::JazzCash => 'JazzCash',
            self::Mobile => 'JazzCash / Easypaisa',
            self::Bank => 'Bank',
        };
    }

    /**
     * The payment methods whose money is in this account. A cheque goes to the bank.
     *
     * @return list<string>
     */
    public function methods(): array
    {
        return $this === self::Bank
            ? [PaymentMethod::Bank->value, PaymentMethod::Cheque->value]
            : [$this->value];
    }

    public static function forMethod(string $method): self
    {
        return $method === PaymentMethod::Cheque->value ? self::Bank : self::from($method);
    }

    /**
     * @return list<string>
     */
    public static function values(): array
    {
        return array_column(self::cases(), 'value');
    }
}
