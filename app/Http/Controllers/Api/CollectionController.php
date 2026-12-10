<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\CollectionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CollectionController extends Controller
{
    /**
     * GET /collections?date=YYYY-MM-DD  (default: yesterday)
     *
     * The accountant's collection list for one delivery day: each customer
     * delivered to, what they paid the driver, what is still due and their
     * older unpaid deliveries; then every other customer who still owes.
     * Record what is collected with POST /payments (with order_id).
     */
    public function index(Request $request, CollectionService $collections): JsonResponse
    {
        $data = $request->validate([
            'date' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
        ]);

        return response()->json($collections->day($data['date'] ?? today()->subDay()->toDateString()));
    }
}
