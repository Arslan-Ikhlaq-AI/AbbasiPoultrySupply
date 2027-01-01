<?php

namespace App\Services;

use App\Models\Customer;
use App\Models\User;
use App\Support\Activity;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Support\Facades\DB;

/**
 * The usual delivery route: every customer in the order the vehicle visits
 * them (1, 2, 3... with no gaps). A new trip starts out in this order; see
 * TripRouteService for the route of one trip.
 */
class CustomerRouteService
{
    /**
     * The customers on the route, first stop first.
     *
     * @return Collection<int, Customer>
     */
    public function stops(): Collection
    {
        return Customer::query()->whereNotNull('route_position')->orderBy('route_position')->orderBy('id')->get();
    }

    /**
     * Active regular customers who have no place on the route yet, neighbours together.
     *
     * @return Collection<int, Customer>
     */
    public function waiting(): Collection
    {
        return Customer::query()->active()->regular()->whereNull('route_position')->orderBy('area')->orderBy('name')->get();
    }

    /**
     * Put a customer at this place; the ones from there on move one place down.
     * Null takes the customer off the route.
     */
    public function place(Customer $customer, ?int $position): void
    {
        if ($position === null && $customer->route_position === null) {
            return;
        }

        DB::transaction(function () use ($customer, $position) {
            $ids = $this->ids()->reject(fn (int $id) => $id === $customer->id)->values()->all();

            if ($position !== null) {
                array_splice($ids, max(0, $position - 1), 0, [$customer->id]);
            }

            $this->write($ids);
        });

        $customer->refresh();
    }

    /**
     * Follow the customer form: the place typed there, and nobody on the route
     * whom we no longer sell to, or who is only a random customer. Without "route_position" the place is kept.
     *
     * @param  array<string, mixed>  $data  validated customer form
     */
    public function follow(Customer $customer, array $data): void
    {
        if (! $customer->is_active || $customer->is_random) {
            $this->place($customer, null);
        } elseif (array_key_exists('route_position', $data)) {
            $this->place($customer, $data['route_position'] === null ? null : (int) $data['route_position']);
        }
    }

    /**
     * Save the whole route. Customers someone else added in the meantime (neither
     * in the list nor taken off) stay on the route, at the end.
     *
     * @param  array<int, int>  $customerIds  first stop first
     * @param  array<int, int>  $removedIds  taken off the route
     * @return int how many stops the route has now
     */
    public function save(array $customerIds, array $removedIds = [], ?User $by = null): int
    {
        $count = DB::transaction(function () use ($customerIds, $removedIds): int {
            $active = Customer::query()->active()->whereKey($customerIds)->pluck('id');
            $ids = collect($customerIds)->unique()->intersect($active);
            $ids = $ids->merge($this->ids()->diff($ids)->diff($removedIds))->values()->all();

            $this->write($ids);

            return count($ids);
        });

        Activity::log('route.saved', "Changed the delivery route ({$count} stops)", properties: ['customers' => $customerIds], user: $by);

        return $count;
    }

    /** @return \Illuminate\Support\Collection<int, int> */
    private function ids(): \Illuminate\Support\Collection
    {
        return Customer::query()->whereNotNull('route_position')->orderBy('route_position')->orderBy('id')->pluck('id');
    }

    /**
     * Number these customers 1, 2, 3... and take everyone else off the route.
     *
     * @param  array<int, int>  $ids
     */
    private function write(array $ids): void
    {
        $current = Customer::query()->whereNotNull('route_position')->pluck('route_position', 'id');
        $gone = $current->keys()->diff($ids);

        if ($gone->isNotEmpty()) {
            Customer::query()->whereKey($gone->all())->update(['route_position' => null]);
        }

        foreach (array_values($ids) as $i => $id) {
            if (($current[$id] ?? null) !== $i + 1) {
                Customer::query()->whereKey($id)->update(['route_position' => $i + 1]);
            }
        }
    }
}
