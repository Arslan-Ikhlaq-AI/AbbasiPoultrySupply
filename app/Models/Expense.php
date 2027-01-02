<?php

namespace App\Models;

use App\Enums\ExpenseStatus;
use App\Enums\PaymentMethod;
use App\Models\Concerns\HasBackupId;
use Database\Factories\ExpenseFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Support\Carbon;

/**
 * Money the business spent (or still has to pay) on one day.
 *
 * @property int $id
 * @property string $expense_date
 * @property string $name
 * @property string|null $reason
 * @property int|null $driver_id Set when the money went to a driver (salary, wage, advance)
 * @property string $amount
 * @property string $paid_amount
 * @property PaymentMethod $method What it was paid from
 * @property ExpenseStatus $status
 * @property int|null $created_by
 * @property Carbon|null $created_at
 * @property Carbon|null $updated_at
 */
#[Fillable(['expense_date', 'name', 'reason', 'driver_id', 'amount', 'paid_amount', 'method', 'created_by'])]
class Expense extends Model
{
    use HasBackupId;

    /** @use HasFactory<ExpenseFactory> */
    use HasFactory;

    protected $attributes = ['paid_amount' => 0, 'method' => 'cash'];

    protected function casts(): array
    {
        return [
            'amount' => 'decimal:2',
            'paid_amount' => 'decimal:2',
            'method' => PaymentMethod::class,
            'status' => ExpenseStatus::class,
        ];
    }

    protected static function booted(): void
    {
        // The status always follows the amounts: nobody can save "paid" with money still owed.
        static::saving(function (Expense $expense) {
            $expense->status = ExpenseStatus::for((float) $expense->amount, (float) $expense->paid_amount);
        });
    }

    /** @return BelongsTo<User, $this> */
    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    /**
     * The driver this money was given to, when it is a salary or advance.
     *
     * @return BelongsTo<Driver, $this>
     */
    public function driver(): BelongsTo
    {
        return $this->belongsTo(Driver::class);
    }

    /** What is still to be paid. */
    public function remaining(): float
    {
        return round(max(0, (float) $this->amount - (float) $this->paid_amount), 2);
    }

    /**
     * The shape the pages use.
     *
     * @return array<string, mixed>
     */
    public function toPage(): array
    {
        return [
            'id' => $this->id,
            'date' => $this->expense_date,
            'name' => $this->name,
            'reason' => $this->reason,
            'amount' => (float) $this->amount,
            'paid_amount' => (float) $this->paid_amount,
            'remaining' => $this->remaining(),
            'method' => $this->method->value,
            'method_label' => $this->method->label(),
            'status' => $this->status->value,
            'driver_id' => $this->driver_id,
            'driver' => $this->relationLoaded('driver') && $this->driver
                ? ['id' => $this->driver->id, 'name' => $this->driver->name]
                : null,
            'created_by' => $this->relationLoaded('creator') && $this->creator
                ? ['id' => $this->creator->id, 'name' => $this->creator->name]
                : null,
        ];
    }
}
