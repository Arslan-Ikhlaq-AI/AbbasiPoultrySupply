<?php

namespace App\Http\Requests;

use App\Enums\ExpenseStatus;
use App\Enums\PaymentMethod;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class ExpenseRequest extends FormRequest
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
            'expense_date' => ['required', 'date_format:Y-m-d', 'before_or_equal:today'],
            'name' => ['required', 'string', 'max:255'],
            'reason' => ['nullable', 'string', 'max:1000'],
            // Money given to a driver (salary, daily wage, advance).
            'driver_id' => ['nullable', 'integer', Rule::exists('drivers', 'id')],
            'amount' => ['required', 'numeric', 'gt:0', 'max:999999999'],
            // Fully paid, half paid or unpaid. Only "half paid" needs the amount paid.
            'status' => ['required', Rule::enum(ExpenseStatus::class)],
            // What it was paid from: cash unless said otherwise.
            'method' => ['nullable', Rule::enum(PaymentMethod::class)],
            'paid_amount' => [
                Rule::requiredIf($this->input('status') === ExpenseStatus::Partial->value),
                'nullable',
                'numeric',
                'gt:0',
                Rule::when($this->input('status') === ExpenseStatus::Partial->value && is_numeric($this->input('amount')), ['lt:amount']),
            ],
        ];
    }

    /** How much has been paid, as the chosen status says. */
    public function paidAmount(): float
    {
        $amount = (float) $this->validated('amount');

        return match (ExpenseStatus::from((string) $this->validated('status'))) {
            ExpenseStatus::Paid => $amount,
            ExpenseStatus::Unpaid => 0.0,
            ExpenseStatus::Partial => (float) $this->validated('paid_amount'),
        };
    }

    /**
     * @return array<string, mixed>
     */
    public function expense(): array
    {
        return [
            'expense_date' => $this->validated('expense_date'),
            'name' => trim((string) $this->validated('name')),
            'reason' => $this->validated('reason') ? trim((string) $this->validated('reason')) : null,
            'driver_id' => $this->validated('driver_id') ? (int) $this->validated('driver_id') : null,
            'amount' => (float) $this->validated('amount'),
            'paid_amount' => $this->paidAmount(),
            'method' => $this->validated('method') ?? PaymentMethod::Cash->value,
        ];
    }

    /**
     * @return array<string, string>
     */
    public function attributes(): array
    {
        return [
            'expense_date' => __('date'),
            'driver_id' => __('driver'),
            'name' => __('expense name'),
            'amount' => __('total amount'),
            'paid_amount' => __('amount paid'),
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'paid_amount.lt' => __('For half paid, the amount paid must be less than the total. If it is all paid, choose “Fully paid”.'),
        ];
    }
}
