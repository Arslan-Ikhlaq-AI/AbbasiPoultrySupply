<?php

namespace App\Http\Controllers;

use App\Services\PreviousAmountService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;

/**
 * The previous amount of a day: type it in, or go back to the amount carried
 * over from the day before.
 */
class PreviousAmountController extends Controller
{
    public function store(Request $request, PreviousAmountService $previous): RedirectResponse
    {
        $data = $request->validate([
            'date' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
            // Below zero when a loss is carried over.
            'amount' => ['required', 'numeric', 'min:-999999999', 'max:999999999'],
            'note' => ['nullable', 'string', 'max:1000'],
        ], [], ['amount' => __('previous amount')]);

        $previous->set($data['date'], (float) $data['amount'], isset($data['note']) ? trim($data['note']) : null, $request->user());

        $this->toast(__('Previous amount saved.'));

        return back();
    }

    public function clear(Request $request, PreviousAmountService $previous): RedirectResponse
    {
        $data = $request->validate(['date' => ['required', 'date_format:Y-m-d']]);

        $previous->clear($data['date'], $request->user());

        $this->toast(__('The amount you typed in was removed.'));

        return back();
    }
}
