<?php

namespace App\Services;

use App\Enums\PoultryType;
use App\Enums\TransferStatus;
use App\Exceptions\BusinessRuleException;
use App\Models\Order;
use App\Models\StockMovement;
use App\Models\Trip;
use App\Models\TripTransfer;
use App\Models\User;
use App\Support\Activity;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;

/**
 * A vehicle has no room for everything it delivers, so another vehicle carries
 * the rest and the driver takes it over on the road. The office plans it, both
 * drivers see it in the app, and the driver who takes the birds says how much
 * they got. Only then the stock moves from the one vehicle to the other.
 */
class TripTransferService
{
    public function __construct(private readonly StockService $stock) {}

    public function plan(Trip $from, Trip $to, PoultryType $type, float $quantity, ?Order $order = null, ?User $by = null, ?string $note = null): TripTransfer
    {
        $from->assertNotEnded();
        $to->assertNotEnded();

        if ($from->trip_date !== $to->trip_date) {
            throw new BusinessRuleException(__('Both vehicles have to deliver on the same day.'));
        }

        if ($from->vehicle_id === $to->vehicle_id) {
            throw new BusinessRuleException(__('Choose another vehicle. Drivers on the same vehicle hand it over instead.'));
        }

        if ($quantity <= 0) {
            throw new BusinessRuleException(__('Enter a quantity greater than zero.'));
        }

        if ($order !== null && ($order->trip_id !== $to->id || ! $order->status->isOpen())) {
            throw new BusinessRuleException(__('Order :number is not an open delivery of :name.', ['number' => $order->number(), 'name' => $to->loadMissing('driver')->driver->name]));
        }

        $transfer = TripTransfer::create([
            'from_trip_id' => $from->id,
            'to_trip_id' => $to->id,
            'order_id' => $order?->id,
            'poultry_type' => $type,
            'quantity' => round($quantity, 2),
            'note' => $note,
            'created_by' => $by?->id,
        ]);

        $from->loadMissing('driver', 'vehicle');
        $to->loadMissing('driver', 'vehicle');
        Activity::log('transfer.planned', "{$to->driver->name} takes {$type->format($quantity)} of {$type->label()} from {$from->label()}".($order ? " for order {$order->number()}" : ''), $to, ['transfer_id' => $transfer->id], $by);

        return $transfer;
    }

    /** The driver has the birds: they are on the second vehicle from now on. */
    public function receive(TripTransfer $transfer, float $quantity, ?User $by = null): TripTransfer
    {
        if ($quantity <= 0) {
            throw new BusinessRuleException(__('Enter a quantity greater than zero.'));
        }

        DB::transaction(function () use ($transfer, $quantity, $by): void {
            // Two taps must not take the same birds twice.
            $locked = TripTransfer::query()->whereKey($transfer->id)->lockForUpdate()->firstOrFail();

            if (! $locked->isPending()) {
                throw new BusinessRuleException(__('This was already taken over or cancelled.'));
            }

            $transfer->load('from.driver', 'from.vehicle', 'to.driver', 'to.vehicle');
            [$from, $to, $type] = [$transfer->from, $transfer->to, $transfer->poultry_type];
            $from->assertNotEnded();
            $to->assertNotEnded();

            // Who gives or takes birds has the vehicle: what the drivers before them left on it is theirs.
            $this->stock->takeOverEarlierShifts($from, $by);
            $this->stock->takeOverEarlierShifts($to, $by);

            $left = max(0, $this->stock->tripBalance($from, $type));

            if ($quantity > $left + 0.02) {
                throw new BusinessRuleException(__(':name has only :quantity of :type in the vehicle.', [
                    'name' => $from->driver->name, 'quantity' => $type->formatDelivery($left), 'type' => __($type->label()),
                ]));
            }

            $quantity = round(min($quantity, $left), 2);
            $this->stock->transfer($transfer, $quantity, $by);
            $transfer->update(['status' => TransferStatus::Done, 'moved_quantity' => $quantity, 'done_at' => now(), 'done_by' => $by?->id]);

            Activity::log('transfer.done', "{$to->driver->name} took {$type->format($quantity)} of {$type->label()} from {$from->label()}", $to, ['transfer_id' => $transfer->id, 'planned' => (float) $transfer->quantity], $by);
        });

        return $transfer;
    }

    /** Not needed any more, or entered by mistake: birds already taken over go back to the first vehicle. */
    public function cancel(TripTransfer $transfer, ?User $by = null): void
    {
        DB::transaction(function () use ($transfer): void {
            $locked = TripTransfer::query()->with('from', 'to')->whereKey($transfer->id)->lockForUpdate()->firstOrFail();

            if ($locked->status === TransferStatus::Done) {
                $locked->from->assertNotEnded();
                $locked->to->assertNotEnded();

                if ($this->stock->tripBalance($locked->to, $locked->poultry_type) + 0.02 < (float) $locked->moved_quantity) {
                    throw new BusinessRuleException(__('Some of these birds were already delivered, so this cannot be taken back.'));
                }

                StockMovement::query()->where('trip_transfer_id', $locked->id)->delete();
            }

            $locked->update(['status' => TransferStatus::Cancelled, 'moved_quantity' => null, 'done_at' => null]);
        });

        Activity::log('transfer.cancelled', "Cancelled taking {$transfer->poultry_type->format($transfer->quantity)} of {$transfer->poultry_type->label()} from another vehicle", $transfer->to, ['transfer_id' => $transfer->id], $by);
    }

    /** The delivery is finished, or left the trip: birds not taken over for it are not needed any more. */
    public function cancelFor(Order $order, ?Trip $unlessFor = null): void
    {
        $this->pending(fn (Builder $q) => $q->where('order_id', $order->id)->when($unlessFor, fn (Builder $q) => $q->where('to_trip_id', '!=', $unlessFor?->id)));
    }

    /** The order got smaller by $less: that much less has to come from another vehicle. */
    public function takeLess(Order $order, PoultryType $type, float $less): void
    {
        $waiting = TripTransfer::query()->where('status', TransferStatus::Pending)->where('order_id', $order->id)->where('poultry_type', $type)->orderByDesc('id')->get();

        foreach ($waiting as $transfer) {
            $off = min($less, (float) $transfer->quantity);
            $less = round($less - $off, 2);
            $left = round((float) $transfer->quantity - $off, 2);
            $transfer->update($left > 0.02 ? ['quantity' => $left] : ['status' => TransferStatus::Cancelled]);
        }
    }

    /** @param  callable(Builder<TripTransfer>): mixed  $which */
    private function pending(callable $which): void
    {
        TripTransfer::query()
            ->where('status', TransferStatus::Pending)
            ->where(fn (Builder $q) => $which($q))
            ->update(['status' => TransferStatus::Cancelled]);
    }

    /** The trip ends: what it was still to take is not needed; with $giving, what it was to give neither. */
    public function cancelForTrip(Trip $trip, bool $giving): void
    {
        $this->pending(fn (Builder $q) => $q->where('to_trip_id', $trip->id)->when($giving, fn (Builder $q) => $q->orWhere('from_trip_id', $trip->id)));
    }

    /** The next driver has the vehicle now: what was still to give (and, with $taking, to take) is theirs. */
    public function moveOn(Trip $from, Trip $to, bool $taking = true): void
    {
        foreach ($taking ? ['from_trip_id', 'to_trip_id'] : ['from_trip_id'] as $side) {
            TripTransfer::query()->where('status', TransferStatus::Pending)->where($side, $from->id)->update([$side => $to->id]);
        }
    }

    /** Birds another driver still has to get from this trip. */
    public function assertNothingToGive(Trip $trip): void
    {
        $waiting = TripTransfer::query()->with('to.driver')->where('status', TransferStatus::Pending)->where('from_trip_id', $trip->id)->first();

        if ($waiting !== null) {
            throw new BusinessRuleException(__(':name still has to take :quantity of :type from this vehicle. Give it first, or ask the office to cancel it.', [
                'name' => $waiting->to->driver->name,
                'quantity' => $waiting->poultry_type->formatDelivery($waiting->quantity),
                'type' => __($waiting->poultry_type->label()),
            ]));
        }
    }
}
