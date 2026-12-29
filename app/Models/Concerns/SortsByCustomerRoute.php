<?php

namespace App\Models\Concerns;

use App\Models\Customer;
use Illuminate\Database\Eloquent\Attributes\Scope;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;

/**
 * For rows with a customer_id (orders, payments): list them in the order of the
 * usual delivery route, the same as Customer::byRoute().
 */
trait SortsByCustomerRoute
{
    /** @param  Builder<covariant Model>  $query */
    #[Scope]
    protected function byCustomerRoute(Builder $query): void
    {
        $customer = fn () => Customer::query()->whereColumn('customers.id', $query->qualifyColumn('customer_id'));

        $query
            ->orderBy($customer()->selectRaw('COALESCE(route_position, '.Customer::OFF_ROUTE.')'))
            ->orderBy($customer()->select('name'));
    }
}
