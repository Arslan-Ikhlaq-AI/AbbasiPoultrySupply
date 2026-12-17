<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\DeliveryRouteRequest;
use App\Http\Resources\RouteStopResource;
use App\Services\CustomerRouteService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * The usual delivery route: in which order the customers are visited.
 */
class DeliveryRouteController extends Controller
{
    public function __construct(private readonly CustomerRouteService $route) {}

    /** GET /delivery-route */
    public function index(Request $request): JsonResponse
    {
        return response()->json(['data' => [
            'stops' => RouteStopResource::collection($this->route->stops())->resolve($request),
            // Active customers without a place on the route.
            'waiting' => RouteStopResource::collection($this->route->waiting())->resolve($request),
        ]]);
    }

    /** PUT /delivery-route  {customer_ids: [first stop, ...], removed_ids: []} */
    public function update(DeliveryRouteRequest $request): JsonResponse
    {
        $this->route->save($request->ids('customer_ids'), $request->ids('removed_ids'), $request->user());

        return $this->index($request);
    }
}
