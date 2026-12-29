<?php

namespace App\Http\Requests;

use App\Enums\ClearanceStatus;
use App\Enums\PaymentMethod;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class PaymentRequest extends FormRequest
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
            'customer_id' => ['required', 'integer', 'exists:customers,id'],
            // Optional: the delivery this money is for. Without it: earlier deliveries (oldest first), old dues, then the day's.
            'order_id' => ['nullable', 'integer', Rule::exists('orders', 'id')->where('customer_id', $this->input('customer_id'))],
            'amount' => ['required', 'numeric', 'gt:0', 'max:999999999'],
            'paid_on' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
            'method' => ['nullable', Rule::enum(PaymentMethod::class)],
            'note' => ['nullable', 'string', 'max:500'],
            // Cheque number, bank or mobile-money transaction id.
            'reference' => ['nullable', 'string', 'max:100'],
            // Not in the account yet. Left out: cheques wait, everything else is received.
            'pending' => ['nullable', 'boolean'],
        ];
    }

    /** Received or waiting to clear, from the "pending" tick or the method. */
    public function clearanceStatus(): ClearanceStatus
    {
        if (! $this->has('pending') || $this->input('pending') === null || $this->input('pending') === '') {
            return ClearanceStatus::defaultFor($this->paymentMethod());
        }

        return $this->boolean('pending') ? ClearanceStatus::Pending : ClearanceStatus::Cleared;
    }

    public function paymentMethod(): PaymentMethod
    {
        return PaymentMethod::tryFrom((string) $this->validated('method')) ?? PaymentMethod::Cash;
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return ['customer_id' => __('customer'), 'order_id' => __('delivery'), 'paid_on' => __('date'), 'reference' => __('reference')];
    }
}
