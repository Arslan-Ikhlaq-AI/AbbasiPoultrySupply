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

class RateService
{
    public function __construct(private readonly WebhookDispatcher $webhooks) {}

    /**
     * Save (or replace) a vendor's rate for one poultry type on one day.
     * $rate is per kg, or per piece for layer.
     * $farm is where the birds are collected; null leaves the saved farm as it is.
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
    ): DailyRate {
        $record = DailyRate::updateOrCreate(
            ['vendor_id' => $vendor->id, 'rate_date' => $date, 'poultry_type' => $type],
            [
                'rate' => $rate,
                'quantity' => $quantity,
                'note' => $note,
                'source' => $source,
                'recorded_by' => $by?->id,
                ...($farm?->columns() ?? []),
            ],
        );

        $record->setRelation('vendor', $vendor);

        if ($farm !== null) {
            // Pickups not yet collected follow the new farm, so the driver goes to the right place.
            PurchasePlanItem::query()
                ->where('vendor_id', $vendor->id)
                ->where('poultry_type', $type)
                ->where('status', PickupStatus::Pending)
                ->whereHas('plan', fn ($q) => $q->where('plan_date', $date))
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
