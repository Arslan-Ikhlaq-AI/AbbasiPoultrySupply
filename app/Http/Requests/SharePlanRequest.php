<?php

namespace App\Http\Requests;

use App\Enums\Unit;
use App\Services\TripPlanService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

/** "Share the orders": the trips to fill, in order, with the maund each can bring. */
class SharePlanRequest extends FormRequest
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
            'date' => ['required', 'date_format:Y-m-d'],
            'trips' => ['required', 'array', 'min:1', 'max:50'],
            'trips.*.id' => ['required', 'integer', 'distinct', 'exists:trips,id'],
            'trips.*.maund' => ['required', 'numeric', 'gt:0', 'max:25000'],
            'way' => ['required', Rule::in(TripPlanService::WAYS)],
            // Another way for one order.
            'ways' => ['nullable', 'array'],
            'ways.*.order_id' => ['required', 'integer'],
            'ways.*.way' => ['required', Rule::in(TripPlanService::WAYS)],
            // The orders that were in the plan when it is given.
            'order_ids' => [Rule::requiredIf($this->isMethod('post')), 'array'],
            'order_ids.*' => ['integer'],
        ];
    }

    /** @return array<int, float> trip id => kg, first to fill first */
    public function limits(): array
    {
        return collect($this->validated('trips'))->mapWithKeys(fn (array $row) => [(int) $row['id'] => round((float) $row['maund'] * Unit::KG_PER_MAUND, 2)])->all();
    }

    /** @return array<int, string> order id => way */
    public function ways(): array
    {
        return collect($this->validated('ways') ?? [])->mapWithKeys(fn (array $row) => [(int) $row['order_id'] => (string) $row['way']])->all();
    }

    /** @return list<int> */
    public function seen(): array
    {
        return array_values(array_map(intval(...), $this->validated('order_ids') ?? []));
    }

    /** @return array<string, string> */
    public function attributes(): array
    {
        return ['trips' => __('trips'), 'trips.*.maund' => __('maund')];
    }
}
