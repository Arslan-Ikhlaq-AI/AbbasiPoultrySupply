<?php

namespace App\Enums;

enum PaymentMethod: string
{
    case Cash = 'cash';
    case Easypaisa = 'easypaisa';
    case JazzCash = 'jazzcash';
    case Bank = 'bank';

    /** Before Easypaisa and JazzCash were two choices. Old payments and old driver apps still use it. */
    case Online = 'online';

    case Cheque = 'cheque';

    public function label(): string
    {
        return match ($this) {
            self::Cash => 'Cash',
            self::Easypaisa => 'Easypaisa',
            self::JazzCash => 'JazzCash',
            self::Bank => 'Bank transfer',
            self::Online => 'JazzCash / Easypaisa',
            self::Cheque => 'Cheque',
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
