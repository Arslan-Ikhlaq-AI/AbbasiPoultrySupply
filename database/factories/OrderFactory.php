<?php

namespace Database\Factories;

use App\Enums\PoultryType;
use App\Models\Customer;
use App\Models\Order;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Order>
 */
class OrderFactory extends Factory
{
    public function definition(): array
    {
        return [
            'customer_id' => Customer::factory(),
            'delivery_date' => today()->toDateString(),
        ];
    }

    /** Add one order line (quantity in kg / pieces). */
    public function withItem(PoultryType $type = PoultryType::Broiler, float $quantity = 100, ?float $rate = 550): static
    {
        return $this->afterCreating(function (Order $order) use ($type, $quantity, $rate) {
            $order->items()->create(['poultry_type' => $type, 'quantity' => $quantity, 'rate' => $rate]);
        });
    }
}
