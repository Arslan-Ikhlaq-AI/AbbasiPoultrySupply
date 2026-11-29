<?php

namespace App\Http\Controllers;

use Illuminate\Support\Carbon;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Dashboard with SAMPLE data.
 *
 * Every number below is placeholder data so the dashboard has something to show.
 * Replace each block with real queries (orders, deliveries, stock) as those
 * modules are built. The headline stats are derived from the same arrays so the
 * cards, chart and lists always agree with each other.
 */
class DashboardController extends Controller
{
    public function __invoke(): Response
    {
        $revenue = $this->revenueLastFourteenDays();
        $orders = $this->recentOrders();
        $deliveries = $this->deliveries();

        $today = end($revenue)['amount'];
        $yesterday = $revenue[count($revenue) - 2]['amount'];

        return Inertia::render('dashboard', [
            'stats' => [
                'revenue' => ['today' => $today, 'yesterday' => $yesterday],
                'orders' => ['today' => 42, 'yesterday' => 37],
                'birds' => ['today' => 6420, 'yesterday' => 6630],
                'vehicles' => [
                    'on_road' => count(array_filter($deliveries, fn ($d) => $d['status'] === 'in_transit')),
                    'total' => count($deliveries),
                ],
            ],
            'revenue' => $revenue,
            'orders' => $orders,
            'stock' => $this->stock(),
            'deliveries' => $deliveries,
        ]);
    }

    /**
     * @return list<array{date: string, amount: int}>
     */
    private function revenueLastFourteenDays(): array
    {
        $amounts = [
            982400, 1045300, 1121800, 876500, 1198200, 1312600, 1254900,
            1018700, 1096400, 1187300, 943800, 1236500, 1121900, 1284500,
        ];

        $start = Carbon::today()->subDays(count($amounts) - 1);

        return array_map(fn (int $amount, int $i) => [
            'date' => $start->copy()->addDays($i)->toDateString(),
            'amount' => $amount,
        ], $amounts, array_keys($amounts));
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function recentOrders(): array
    {
        return [
            ['id' => 'APS-10487', 'customer' => 'Royal Caterers', 'items' => '500 kg dressed chicken', 'amount' => 310000, 'status' => 'processing', 'time' => '11:42 AM'],
            ['id' => 'APS-10486', 'customer' => 'Green Valley Farms', 'items' => '40 bags starter feed', 'amount' => 152000, 'status' => 'in_transit', 'time' => '11:05 AM'],
            ['id' => 'APS-10485', 'customer' => 'City Broast Centre', 'items' => '220 kg boneless', 'amount' => 143000, 'status' => 'in_transit', 'time' => '10:18 AM'],
            ['id' => 'APS-10484', 'customer' => 'Fresh Mart Superstore', 'items' => '60 egg trays', 'amount' => 25800, 'status' => 'delivered', 'time' => '09:36 AM'],
            ['id' => 'APS-10483', 'customer' => 'Grill House', 'items' => '150 live broilers', 'amount' => 87750, 'status' => 'in_transit', 'time' => '08:50 AM'],
            ['id' => 'APS-10482', 'customer' => 'Al-Madina Hotel', 'items' => '320 kg dressed chicken', 'amount' => 198400, 'status' => 'delivered', 'time' => '08:15 AM'],
        ];
    }

    /**
     * @return list<array{name: string, quantity: int, capacity: int, unit: string}>
     */
    private function stock(): array
    {
        return [
            ['name' => 'Live broilers', 'quantity' => 2350, 'capacity' => 4000, 'unit' => 'birds'],
            ['name' => 'Dressed chicken', 'quantity' => 640, 'capacity' => 1500, 'unit' => 'kg'],
            ['name' => 'Day-old chicks', 'quantity' => 1800, 'capacity' => 2500, 'unit' => 'chicks'],
            ['name' => 'Poultry feed', 'quantity' => 145, 'capacity' => 400, 'unit' => 'bags'],
            ['name' => 'Eggs', 'quantity' => 85, 'capacity' => 400, 'unit' => 'trays'],
        ];
    }

    /**
     * @return list<array<string, mixed>>
     */
    private function deliveries(): array
    {
        return [
            ['vehicle' => 'APS-T01', 'driver' => 'Bilal Ahmed', 'destination' => 'City Broast Centre', 'progress' => 72, 'eta' => '14 min', 'status' => 'in_transit'],
            ['vehicle' => 'APS-T02', 'driver' => 'Usman Tariq', 'destination' => 'Grill House', 'progress' => 38, 'eta' => '35 min', 'status' => 'in_transit'],
            ['vehicle' => 'APS-T03', 'driver' => 'Hamza Ali', 'destination' => 'Royal Caterers', 'progress' => 10, 'eta' => 'Loading', 'status' => 'loading'],
            ['vehicle' => 'APS-T04', 'driver' => 'Zubair Hussain', 'destination' => 'Al-Madina Hotel', 'progress' => 100, 'eta' => 'Delivered', 'status' => 'delivered'],
            ['vehicle' => 'APS-T05', 'driver' => 'Faisal Raza', 'destination' => 'Green Valley Farms', 'progress' => 55, 'eta' => '22 min', 'status' => 'in_transit'],
        ];
    }
}
