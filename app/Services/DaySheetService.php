<?php

namespace App\Services;

use App\Enums\OrderStatus;
use App\Enums\PoultryType;
use App\Enums\StockMovementType;
use App\Models\Expense;
use App\Models\Order;
use App\Models\Purchase;
use App\Models\SellingRate;
use App\Models\StockMovement;
use App\Models\Trip;
use Illuminate\Support\Collection;

/**
 * The day sheet: one simple page per day, as the office writes it by hand.
 * What was bought, what each customer got, what was lost, the expenses, and
 * the profit or loss. The page and the PDF both show exactly this.
 *
 * The totals come from DaySummaryService, so they are the same everywhere.
 */
class DaySheetService
{
    public function __construct(
        private readonly DaySummaryService $summary,
        private readonly StockService $stock,
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function day(string $date): array
    {
        return $this->sheets($date, $date)[0];
    }

    /**
     * One sheet for each day from $from to $to.
     *
     * @return list<array<string, mixed>>
     */
    public function sheets(string $from, string $to): array
    {
        $day = fn (string $column) => fn ($row) => substr((string) $row->{$column}, 0, 10);

        $purchases = Purchase::query()->with('vendor:id,name')
            ->whereBetween('purchase_date', [$from, $to])->orderBy('id')->get()->groupBy($day('purchase_date'));
        $orders = Order::query()->with('customer:id,name', 'items')
            ->whereBetween('delivery_date', [$from, $to])->whereIn('status', OrderStatus::delivered())
            ->byCustomerRoute()->orderBy('id')->get()->groupBy($day('delivery_date'));
        $expenses = Expense::query()->with('driver:id,name')
            ->whereBetween('expense_date', [$from, $to])->orderBy('id')->get()->groupBy($day('expense_date'));
        $losses = StockMovement::query()->where('type', StockMovementType::Loss)
            ->whereBetween('movement_date', [$from, $to])->get()->groupBy($day('movement_date'));
        $trips = Trip::query()->with('vehicle:id,plate_number')
            ->whereBetween('trip_date', [$from, $to])->orderBy('id')->get()->groupBy($day('trip_date'));

        return array_map(function (array $totals) use ($purchases, $orders, $expenses, $losses, $trips): array {
            $date = $totals['date'];
            $bought = $purchases[$date] ?? collect();
            $sold = $orders[$date] ?? collect();
            $spent = $expenses[$date] ?? collect();
            $lost = $losses[$date] ?? collect();

            return [
                'date' => $date,
                'is_empty' => $bought->isEmpty() && $sold->isEmpty() && $spent->isEmpty() && $lost->isEmpty(),
                'sale_rates' => $this->saleRates($date, $sold),
                'vehicles' => ($trips[$date] ?? collect())->pluck('vehicle.plate_number')->filter()->unique()->values()->all(),
                'bought' => $this->bought($bought),
                'customers' => $this->customers($sold),
                'loss' => $this->loss($lost, $bought),
                'expenses' => $spent->map(fn (Expense $e) => [
                    'id' => $e->id,
                    'name' => $e->driver === null ? $e->name : "{$e->name} - {$e->driver->name}",
                    'amount' => (float) $e->amount,
                ])->values()->all(),
                'totals' => [
                    'sale' => $totals['sales'],
                    'purchase' => $totals['purchases'],
                    'gross_profit' => $totals['gross_profit'],
                    // Driver pay is an expense of the day too.
                    'expense' => round($totals['expenses'] + $totals['salaries'], 2),
                    'net_profit' => $totals['net_profit'],
                ],
            ];
        }, $this->summary->days($from, $to)['rows']);
    }

    /**
     * The broiler rate, and those of the other types when they were sold.
     *
     * @param  Collection<int, Order>  $orders
     * @return list<array{type: string, rate: float}>
     */
    private function saleRates(string $date, Collection $orders): array
    {
        $sold = $orders->flatMap(fn (Order $o) => $o->items->pluck('poultry_type'));
        $rates = [];

        foreach (PoultryType::cases() as $type) {
            $rate = $type === PoultryType::Broiler || $sold->contains($type) ? SellingRate::rateFor($type, $date) : null;

            if ($rate !== null) {
                $rates[] = ['type' => $type->value, 'rate' => (float) $type->rateToTrade($rate)];
            }
        }

        return $rates;
    }

    /**
     * Per type: who it was bought from, how much, and what it cost.
     *
     * @param  Collection<int, Purchase>  $purchases
     * @return array<string, array{suppliers: list<string>, weight: string, amount: float}|null>
     */
    private function bought(Collection $purchases): array
    {
        return $this->perType(function (PoultryType $type) use ($purchases): ?array {
            $rows = $purchases->where('poultry_type', $type);

            return $rows->isEmpty() ? null : [
                'suppliers' => array_values($rows->map(fn (Purchase $p) => $p->vendor->name)->unique()->all()),
                'weight' => $this->quantity($type, $rows->sum(fn (Purchase $p) => (float) $p->quantity)),
                'amount' => round($rows->sum(fn (Purchase $p) => (float) $p->amount), 2),
            ];
        });
    }

    /**
     * One line per customer, all their deliveries of the day together.
     *
     * @param  Collection<int, Order>  $orders
     * @return list<array{id: int, name: string, quantities: array<string, string|null>, amount: float}>
     */
    private function customers(Collection $orders): array
    {
        return array_values($orders->groupBy('customer_id')->map(function (Collection $mine): array {
            /** @var Order $first */
            $first = $mine->first();
            $items = $mine->flatMap(fn (Order $o) => $o->items);

            return [
                'id' => $first->customer_id,
                'name' => $first->customer->name,
                'quantities' => $this->perType(function (PoultryType $type) use ($items): ?string {
                    $lines = $items->where('poultry_type', $type);
                    $quantity = (float) $lines->sum(fn ($i) => (float) $i->delivered_quantity);

                    // The kg is what was on the customer's own scale (38 kg a maund, or theirs).
                    return $quantity <= 0 ? null : $this->quantity(
                        $type,
                        $quantity,
                        $lines->sum(fn ($i) => (float) $i->weightOf($i->delivered_quantity)),
                    );
                }),
                'amount' => round($mine->sum(fn (Order $o) => (float) $o->total_amount), 2),
            ];
        })->all());
    }

    /**
     * What was lost, and what it had cost: at the day's buying rate, or the
     * last known one. It is already inside the total purchase.
     *
     * @param  Collection<int, StockMovement>  $losses
     * @param  Collection<int, Purchase>  $purchases
     * @return array{quantities: array<string, string|null>, amount: float}
     */
    private function loss(Collection $losses, Collection $purchases): array
    {
        $amount = 0.0;

        $quantities = $this->perType(function (PoultryType $type) use ($losses, $purchases, &$amount): ?string {
            $lost = (float) $losses->where('poultry_type', $type)->sum(fn (StockMovement $m) => (float) $m->quantity);

            if ($lost <= 0) {
                return null;
            }

            $bought = $purchases->where('poultry_type', $type);
            $quantity = (float) $bought->sum(fn (Purchase $p) => (float) $p->quantity);
            $amount += $lost * ($quantity > 0
                ? $bought->sum(fn (Purchase $p) => (float) $p->amount) / $quantity
                : ($this->stock->unitCost($type) ?? 0.0));

            return $this->quantity($type, $lost);
        });

        return ['quantities' => $quantities, 'amount' => round($amount)];
    }

    /**
     * @template T
     *
     * @param  callable(PoultryType): T  $value
     * @return array<string, T>
     */
    private function perType(callable $value): array
    {
        $row = [];

        foreach (PoultryType::cases() as $type) {
            $row[$type->value] = $value($type);
        }

        return $row;
    }

    /**
     * As under the headings of the sheet: broiler in maund / kg, "10 / 400",
     * breeder in kg and layer in pieces. $weight is the kg to show, when it is
     * not the stored one.
     */
    private function quantity(PoultryType $type, float $quantity, ?float $weight = null): string
    {
        $trade = $this->number((float) $type->toTrade($quantity));

        return $type->tradeUnit() === $type->baseUnit() ? $trade : $trade.' / '.$this->number($weight ?? $quantity);
    }

    /** 1500.50 -> "1,500.5" */
    private function number(float $value): string
    {
        return rtrim(rtrim(number_format($value, 3), '0'), '.');
    }
}
