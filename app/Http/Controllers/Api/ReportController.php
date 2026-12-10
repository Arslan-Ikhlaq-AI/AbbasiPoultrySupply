<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\DashboardService;
use App\Services\ReportService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Settlement reports. Every report takes ?from=YYYY-MM-DD&to=YYYY-MM-DD
 * (both default to today), so a day, a week or a month all work.
 */
class ReportController extends Controller
{
    public function __construct(private readonly ReportService $reports) {}

    public function dashboard(DashboardService $dashboard): JsonResponse
    {
        return response()->json(['data' => $dashboard->today()]);
    }

    /** Report 1: what was delivered, and what was paid on the spot. */
    public function deliveries(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->reports->deliverySettlement(...$this->range($request))]);
    }

    /** Report 2: money collected by the cashier for earlier deliveries. */
    public function collections(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->reports->collectionSettlement(...$this->range($request))]);
    }

    public function summary(Request $request): JsonResponse
    {
        return response()->json(['data' => $this->reports->summary(...$this->range($request))]);
    }

    /**
     * @return array{0: string, 1: string}
     */
    private function range(Request $request): array
    {
        $data = $request->validate([
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', 'after_or_equal:from'],
        ]);

        $from = $data['from'] ?? today()->toDateString();

        return [$from, $data['to'] ?? $from];
    }
}
