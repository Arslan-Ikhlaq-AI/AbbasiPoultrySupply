<?php

namespace App\Http\Controllers;

use App\Http\Requests\DeliveryRouteRequest;
use App\Http\Resources\RouteStopResource;
use App\Services\CustomerRouteService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * The usual delivery route: in which order the customers are visited.
 */
class DeliveryRouteController extends Controller
{
    public function index(Request $request, CustomerRouteService $route): Response
    {
        return Inertia::render('delivery-route/index', [
            'stops' => RouteStopResource::collection($route->stops())->resolve($request),
            'waiting' => RouteStopResource::collection($route->waiting())->resolve($request),
        ]);
    }

    public function update(DeliveryRouteRequest $request, CustomerRouteService $route): RedirectResponse
    {
        $count = $route->save($request->ids('customer_ids'), $request->ids('removed_ids'), $request->user());

        $this->toast(__('Route saved: :count stops. New trips will follow it.', ['count' => $count]));

        return to_route('delivery-route.index');
    }
}
