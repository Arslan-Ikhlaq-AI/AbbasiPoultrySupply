<?php

namespace App\Services;

use App\Enums\PickupStatus;
use App\Enums\PoultryType;
use App\Enums\RateSource;
use App\Enums\WebhookEvent;
use App\Http\Resources\RateResource;
use App\Models\DailyRate;
use App\Models\PurchasePlanItem;
use App\Models\User;
use App\Models\Vendor;
use App\Services\Webhooks\WebhookDispatcher;
use App\Support\Farm;
use Illuminate\Support\Facades\DB;

class RateService
{
    public function __construct(private readonly WebhookDispatcher $webhooks) {}

    /**
     * Save (or replace) a vendor's rate for one poultry type and one settlement day.
     * $date is the day the vendor gave the rate; $settlementDate is the day we buy
     * at it (the next day when not given). The purchase plan and reports use the
     * settlement day.
     * $rate is per kg, or per piece for layer.
     * $farm is where the birds are collected; null leaves the saved farm as it is.
     * $replacing is the rate being changed: removed when the change moves it to another settlement day.
     */
    public function record(
        Vendor $vendor,
        PoultryType $type,
        string $date,
        float $rate,
        ?int $quantity = null,
        ?string $note = null,
        RateSource $source = RateSource::Manual,
        ?User $by = null,
        ?Farm $farm = null,
        ?string $settlementDate = null,
        ?DailyRate $replacing = null,
    ): DailyRate {
        $settlementDate ??= DailyRate::defaultSettlementDate($date);

        $record = DB::transaction(function () use ($vendor, $type, $date, $settlementDate, $rate, $quantity, $note, $source, $by, $farm, $replacing): DailyRate {
            $record = DailyRate::updateOrCreate(
                ['vendor_id' => $vendor->id, 'settlement_date' => $settlementDate, 'poultry_type' => $type],
                [
                    'rate_date' => $date,
                    'rate' => $rate,
                    'quantity' => $quantity,
                    'note' => $note,
                    'source' => $source,
                    'recorded_by' => $by?->id,
                    ...($farm?->columns() ?? []),
                ],
            );

            $moved = $replacing !== null
                && $replacing->exists
                && $replacing->id !== $record->id
                && $replacing->vendor_id === $vendor->id
                && $replacing->poultry_type === $type;

            if ($moved) {
                // The rate moved to another settlement day: keep only the new one.
                if ($replacing->is_selected && ! $record->is_selected) {
                    $record->update(['is_selected' => true]);
                }

                $replacing->delete();
            }

            return $record;
        });

        $record->setRelation('vendor', $vendor);

        if ($farm !== null) {
            // Pickups not yet collected follow the new farm, so the driver goes to the right place.
            PurchasePlanItem::query()
                ->where('vendor_id', $vendor->id)
                ->where('poultry_type', $type)
                ->where('status', PickupStatus::Pending)
                // The plan is for the day we buy: the settlement day.
                ->whereHas('plan', fn ($q) => $q->where('plan_date', $settlementDate))
                ->update($farm->columns());
        }

        $this->webhooks->dispatch(WebhookEvent::RateReceived, [
            'rate' => (new RateResource($record))->resolve(),
        ]);

        return $record;
    }

    /** Tick or untick "we are buying from this vendor today". */
    public function select(DailyRate $rate, bool $selected): DailyRate
    {
        $rate->update(['is_selected' => $selected]);

        return $rate;
    }
}
