<?php

namespace App\Enums;

enum PaymentSource: string
{
    /** Taken by the driver when the birds were handed over. */
    case Delivery = 'delivery';

    /** Collected later by the cashier (Munshi). */
    case Collection = 'collection';
}
