<?php

namespace App\Http\Controllers;

use App\Enums\PoultryType;
use App\Services\OrderService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/**
 * The standard rate customers pay on a day, for every type at once
 * (the "Today's selling rate" card on the dashboard).
 */
class SellingRateController extends Controller
{
    public function store(Request $request, OrderService $orders): RedirectResponse
    {
        $rules = ['rate_date' => ['required', 'date_format:Y-m-d'], 'rates' => ['required', 'array']];
        $attributes = [];

        foreach (PoultryType::cases() as $type) {
            $rules["rates.{$type->value}"] = ['nullable', 'numeric', 'gt:0', 'max:100000'];
            $attributes["rates.{$type->value}"] = __(':type rate', ['type' => __($type->label())]);
        }

        $data = $request->validate($rules, [], $attributes);

        // A box left empty keeps the rate that type already has.
        $rates = [];

        foreach (PoultryType::cases() as $type) {
            $rate = $request->input("rates.{$type->value}");

            if (is_numeric($rate)) {
                $rates[$type->value] = round((float) $rate, 2);
            }
        }

        if ($rates === []) {
            throw ValidationException::withMessages(['rates' => __('Enter at least one rate.')]);
        }

        $moved = $orders->setSellingRates($data['rate_date'], $rates, $request->user());

        $this->toast(match (true) {
            $moved === 1 => __('Rates saved. 1 open order now uses them.'),
            $moved > 1 => __('Rates saved. :count open orders now use them.', ['count' => $moved]),
            default => __('Rates saved.'),
        });

        return back();
    }
}
