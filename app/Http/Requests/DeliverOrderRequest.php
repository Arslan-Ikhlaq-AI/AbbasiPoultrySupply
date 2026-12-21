<?php

namespace App\Http\Requests;

use App\Enums\PaymentMethod;
use App\Enums\Unit;
use App\Models\Order;
use App\Models\OrderItem;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class DeliverOrderRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            // Leave "items" out to deliver exactly what was ordered.
            'items' => ['nullable', 'array'],
            'items.*.id' => ['required', 'integer'],
            'items.*.delivered_quantity' => ['required_without:items.*.delivered_weight', 'nullable', 'numeric', 'min:0', 'max:1000000'],
            'items.*.unit' => ['nullable', Rule::enum(Unit::class)],
            // Instead of delivered_quantity: the kg on the customer's scale (a maund of broiler is the order's kg_per_maund).
            'items.*.delivered_weight' => ['nullable', 'numeric', 'min:0', 'max:1000000'],
            // That was all of this type in the vehicle: what is missing is saved as weight loss.
            'items.*.nothing_left' => ['nullable', 'boolean'],
            'amount_collected' => ['nullable', 'numeric', 'min:0', 'max:999999999'],
            'method' => ['nullable', Rule::enum(PaymentMethod::class)],
            // Office only: the bill typed by hand (manual_bill = 0 puts it back to the rate).
            'manual_bill' => ['nullable', 'boolean'],
            'bill_amount' => ['required_if_accepted:manual_bill', 'nullable', 'numeric', 'min:0', 'max:999999999'],
            'note' => ['nullable', 'string', 'max:500'],
            'partial' => ['nullable', 'boolean'],
        ];
    }

    /**
     * Delivered quantities in kg / pieces, keyed by order item id.
     *
     * @return array<int, float>
     */
    public function quantities(Order $order): array
    {
        $lines = $order->items->keyBy('id');
        $quantities = [];

        foreach ($this->validated('items') ?? [] as $row) {
            $line = $lines->get((int) $row['id']);

            if (! $line instanceof OrderItem) {
                continue; // not a line of this order
            }

            if (($row['delivered_weight'] ?? '') !== '' && $row['delivered_weight'] !== null) {
                $quantities[(int) $row['id']] = $line->fromWeight((float) $row['delivered_weight']);

                continue;
            }

            $unit = Unit::tryFrom((string) ($row['unit'] ?? ''));

            $quantities[(int) $row['id']] = $line->poultry_type->toBase(
                (float) $row['delivered_quantity'],
                $unit && $line->poultry_type->allows($unit) ? $unit : null,
            );
        }

        return $quantities;
    }

    /**
     * The order lines of which the driver gave all that was in the vehicle.
     *
     * @return list<int> order item ids
     */
    public function emptied(Order $order): array
    {
        $ids = $order->items->modelKeys();
        $emptied = [];

        foreach ($this->validated('items') ?? [] as $row) {
            if (filter_var($row['nothing_left'] ?? false, FILTER_VALIDATE_BOOLEAN) && in_array((int) $row['id'], $ids, true)) {
                $emptied[] = (int) $row['id'];
            }
        }

        return $emptied;
    }

    public function amountCollected(): float
    {
        return (float) ($this->validated('amount_collected') ?? 0);
    }

    /** The bill typed by hand; null = by the rates; false = nothing said about it. */
    public function bill(): float|false|null
    {
        if ($this->validated('manual_bill') === null) {
            return false;
        }

        return $this->boolean('manual_bill') ? (float) $this->validated('bill_amount') : null;
    }

    public function paymentMethod(): PaymentMethod
    {
        return PaymentMethod::tryFrom((string) $this->validated('method')) ?? PaymentMethod::Cash;
    }

    public function partial(): ?bool
    {
        return $this->has('partial') && $this->input('partial') !== null ? $this->boolean('partial') : null;
    }
}
