<?php

namespace Database\Factories;

use App\Models\Expense;
use Illuminate\Database\Eloquent\Factories\Factory;

/**
 * @extends Factory<Expense>
 */
class ExpenseFactory extends Factory
{
    /**
     * @return array<string, mixed>
     */
    public function definition(): array
    {
        $amount = fake()->numberBetween(5, 200) * 100;

        return [
            'expense_date' => today()->toDateString(),
            'name' => fake()->randomElement(['Diesel', 'Labour', 'Shop rent', 'Electricity bill', 'Vehicle repair', 'Tea and food']),
            'reason' => fake()->optional()->sentence(),
            'amount' => $amount,
            'paid_amount' => $amount,
        ];
    }

    public function unpaid(): static
    {
        return $this->state(fn () => ['paid_amount' => 0]);
    }
}
