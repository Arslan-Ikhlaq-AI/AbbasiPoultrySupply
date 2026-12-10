<?php

namespace App\Services;

use App\Enums\PaymentMethod;
use App\Enums\PoultryType;
use App\Enums\PurchaseKind;
use App\Exceptions\BusinessRuleException;
use App\Models\Purchase;
use App\Models\User;
use App\Models\Vendor;
use App\Models\VendorPayment;
use App\Support\Activity;
use Illuminate\Support\Facades\DB;

/**
 * Bulk purchases straight into the warehouse, and money paid to vendors.
 */
class PurchaseService
{
    public function __construct(private readonly StockService $stock) {}

    /**
     * Buy for the warehouse (Ramadan, special days): no customer delivery involved.
     * $quantity is what the vendor is paid for, in kg / pieces; $received is what
     * reached the warehouse when some died or went missing on the way (null = all).
     */
    public function stock(Vendor $vendor, PoultryType $type, float $quantity, float $rate, string $date, ?string $note = null, ?User $by = null, ?float $received = null): Purchase
    {
        $received = $this->checkStocking($quantity, $rate, $received);

        return DB::transaction(function () use ($vendor, $type, $quantity, $received, $rate, $date, $note, $by) {
            $purchase = Purchase::create([
                'vendor_id' => $vendor->id,
                'purchase_date' => $date,
                'poultry_type' => $type,
                'quantity' => $quantity,
                'received_quantity' => $received,
                'rate' => $rate,
                'amount' => round($quantity * $rate, 2),
                'kind' => PurchaseKind::Stocking,
                'note' => $note,
                'created_by' => $by?->id,
            ]);

            $purchase->setRelation('vendor', $vendor);
            $this->stock->syncPurchase($purchase);

            $short = $purchase->shortfall();

            Activity::log(
                'purchase.stocked',
                "Bought {$type->format($quantity)} of {$type->label()} from {$vendor->name} for the warehouse"
                    .($short > 0 ? " ({$type->format($short)} short on arrival)" : ''),
                $purchase,
                user: $by,
            );

            return $purchase;
        });
    }

    /**
     * Correct a warehouse purchase: a wrong figure, the vendor, the day, or how
     * much really arrived. The stock and the arrival loss follow the new figures.
     */
    public function update(Purchase $purchase, Vendor $vendor, PoultryType $type, float $quantity, float $rate, string $date, ?string $note = null, ?User $by = null, ?float $received = null): Purchase
    {
        if ($purchase->kind !== PurchaseKind::Stocking) {
            throw new BusinessRuleException(__('This purchase belongs to a purchase plan. Change it on the plan instead.'));
        }

        $received = $this->checkStocking($quantity, $rate, $received);

        return DB::transaction(function () use ($purchase, $vendor, $type, $quantity, $received, $rate, $date, $note, $by) {
            $before = [
                'vendor' => $purchase->vendor?->name,
                'poultry_type' => $purchase->poultry_type->value,
                'quantity' => (float) $purchase->quantity,
                'received' => $purchase->received(),
                'rate' => (float) $purchase->rate,
                'date' => $purchase->purchase_date,
            ];

            $purchase->update([
                'vendor_id' => $vendor->id,
                'purchase_date' => $date,
                'poultry_type' => $type,
                'quantity' => $quantity,
                'received_quantity' => $received,
                'rate' => $rate,
                'amount' => round($quantity * $rate, 2),
                'note' => $note,
            ]);

            $purchase->setRelation('vendor', $vendor);
            $this->stock->syncPurchase($purchase);

            Activity::log(
                'purchase.updated',
                "Changed the warehouse purchase from {$vendor->name}: {$type->format($quantity)} of {$type->label()}"
                    .($purchase->shortfall() > 0 ? ", {$type->format($purchase->received())} arrived" : ''),
                $purchase,
                ['before' => $before],
                $by,
            );

            return $purchase;
        });
    }

    /** Validates the figures of a warehouse purchase; returns what to store as received. */
    private function checkStocking(float $quantity, float $rate, ?float $received): ?float
    {
        if ($quantity <= 0 || $rate <= 0) {
            throw new BusinessRuleException(__('Enter the quantity and the rate.'));
        }

        if ($received !== null && ($received < 0 || $received > $quantity + 0.001)) {
            throw new BusinessRuleException(__('What arrived cannot be more than what was bought.'));
        }

        // Everything arrived: nothing to remember.
        return $received === null || abs($received - $quantity) < 0.01 ? null : round($received, 2);
    }

    /** Remove a warehouse purchase entered by mistake (stock goes back down). */
    public function remove(Purchase $purchase, ?User $by = null): void
    {
        if ($purchase->kind !== PurchaseKind::Stocking) {
            throw new BusinessRuleException(__('This purchase belongs to a purchase plan. Undo the collection on the plan instead.'));
        }

        DB::transaction(function () use ($purchase, $by) {
            Activity::log(
                'purchase.removed',
                "Removed the warehouse purchase of {$purchase->poultry_type->format($purchase->quantity)} from {$purchase->vendor->name}",
                $purchase->vendor,
                user: $by,
            );

            $this->stock->forgetPurchase($purchase);
        });
    }

    public function payVendor(Vendor $vendor, float $amount, string $date, PaymentMethod $method = PaymentMethod::Cash, ?string $note = null, ?User $by = null, ?string $reference = null): VendorPayment
    {
        if ($amount <= 0) {
            throw new BusinessRuleException(__('Enter an amount greater than zero.'));
        }

        $payment = VendorPayment::create([
            'vendor_id' => $vendor->id,
            'amount' => round($amount, 2),
            'paid_on' => $date,
            'method' => $method,
            'reference' => $reference !== null && trim($reference) !== '' ? trim($reference) : null,
            'note' => $note,
            'created_by' => $by?->id,
        ]);

        Activity::log('vendor.paid', 'Paid Rs '.number_format($amount)." to {$vendor->name}", $vendor, user: $by);

        return $payment;
    }
}
