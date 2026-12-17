<?php

namespace App\Http\Requests;

use App\Models\Trip;
use Illuminate\Contracts\Validation\Validator;
use Illuminate\Foundation\Http\FormRequest;

class TripRequest extends FormRequest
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
        $editing = $this->route('trip') !== null;

        return [
            // The delivery date, and the day the trip is made (today when left out).
            'trip_date' => [$editing ? 'nullable' : 'required', 'date_format:Y-m-d'],
            'created_date' => ['nullable', 'date_format:Y-m-d'],
            // One driver, or (for a new trip) every driver on it in the order they take the vehicle.
            'driver_id' => [$editing || ! $this->has('driver_ids') ? 'required' : 'nullable', 'integer', 'exists:drivers,id'],
            'driver_ids' => [$editing ? 'prohibited' : 'sometimes', 'array', 'min:1', 'max:10'],
            'driver_ids.*' => ['integer', 'distinct', 'exists:drivers,id'],
            'vehicle_id' => ['required', 'integer', 'exists:vehicles,id'],
            'note' => ['nullable', 'string', 'max:500'],
        ];
    }

    /**
     * @return list<callable(Validator): void>
     */
    public function after(): array
    {
        return [function (Validator $validator): void {
            $trip = $this->route('trip');
            $delivery = $this->input('trip_date') ?: ($trip instanceof Trip ? $trip->trip_date : null);
            $created = $this->input('created_date');

            if ($validator->errors()->isEmpty() && $created && $delivery && $created > $delivery) {
                $validator->errors()->add('created_date', __('The created date cannot be after the delivery date.'));
            }
        }];
    }

    /**
     * @return array<int, int>
     */
    public function driverIds(): array
    {
        return array_map(intval(...), $this->validated('driver_ids') ?? [$this->validated('driver_id')]);
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'driver_id' => __('driver'),
            'driver_ids' => __('driver'),
            'vehicle_id' => __('vehicle'),
            'trip_date' => __('delivery date'),
            'created_date' => __('created date'),
        ];
    }
}
