<?php

namespace App\Enums;

/**
 * Stock sits in one of two places: on a vehicle, or in the warehouse.
 * Each movement type says which of the two it changes.
 */
enum StockMovementType: string
{
    /** Driver collected from a vendor: vehicle +. (No trip: warehouse +.) */
    case Collected = 'collected';
    /** Bulk purchase received at the warehouse: warehouse +. */
    case Stocked = 'stocked';
    /** Handed to a customer: vehicle -. (No trip: warehouse -.) */
    case Delivered = 'delivered';
    /** Taken out of the warehouse onto a vehicle. */
    case Loaded = 'loaded';
    /** Unsold stock brought back: vehicle -, warehouse +. */
    case Returned = 'returned';
    /** Dead birds, weight loss, missing stock. */
    case Loss = 'loss';
    /** Manual correction of the warehouse count. */
    case Adjustment = 'adjustment';
    /**
     * The vehicle changed driver with stock still on it: vehicle - on the
     * trip that handed it over, vehicle + on the trip that took it (a pair).
     * Birds taken over by another vehicle on the road are the same (see TripTransfer).
     */
    case Handover = 'handover';
    /** Taken on guarantee and not sold: given back to the vendor. Vehicle - (or warehouse -). */
    case VendorReturn = 'vendor_return';

    public function label(): string
    {
        return match ($this) {
            self::Collected => 'Collected from vendor',
            self::Stocked => 'Bought into warehouse',
            self::Delivered => 'Delivered to customer',
            self::Loaded => 'Loaded from warehouse',
            self::Returned => 'Returned to warehouse',
            self::Loss => 'Loss',
            self::Adjustment => 'Manual adjustment',
            self::Handover => 'Handed to next driver',
            self::VendorReturn => 'Given back to vendor',
        };
    }
}
