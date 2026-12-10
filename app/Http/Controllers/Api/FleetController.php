<?php

namespace App\Http\Controllers\Api;

use App\Exceptions\BusinessRuleException;
use App\Http\Controllers\Controller;
use App\Http\Requests\DriverRequest;
use App\Http\Requests\VehicleRequest;
use App\Http\Resources\DriverResource;
use App\Http\Resources\VehicleResource;
use App\Models\Driver;
use App\Models\Vehicle;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Support\Arr;

/**
 * Drivers and vehicles. (Driver logins are created on the web Fleet page.)
 */
class FleetController extends Controller
{
    public function drivers(): AnonymousResourceCollection
    {
        return DriverResource::collection(Driver::query()->with('user')->orderBy('name')->get());
    }

    public function storeDriver(DriverRequest $request): JsonResponse
    {
        $driver = Driver::create(Arr::except($request->validated(), ['login_email', 'login_password']));

        return (new DriverResource($driver))->response()->setStatusCode(201);
    }

    public function showDriver(Driver $driver): DriverResource
    {
        return new DriverResource($driver->load('user'));
    }

    public function updateDriver(DriverRequest $request, Driver $driver): DriverResource
    {
        $driver->update(Arr::except($request->validated(), ['login_email', 'login_password']));

        return new DriverResource($driver);
    }

    public function destroyDriver(Driver $driver): JsonResponse
    {
        if ($driver->trips()->exists()) {
            throw new BusinessRuleException('This driver has past trips, so it cannot be deleted. Mark it inactive instead.');
        }

        $driver->delete();

        return response()->json(null, 204);
    }

    public function vehicles(): AnonymousResourceCollection
    {
        return VehicleResource::collection(Vehicle::query()->orderBy('name')->get());
    }

    public function storeVehicle(VehicleRequest $request): JsonResponse
    {
        return (new VehicleResource(Vehicle::create($request->validated())))->response()->setStatusCode(201);
    }

    public function showVehicle(Vehicle $vehicle): VehicleResource
    {
        return new VehicleResource($vehicle);
    }

    public function updateVehicle(VehicleRequest $request, Vehicle $vehicle): VehicleResource
    {
        $vehicle->update($request->validated());

        return new VehicleResource($vehicle);
    }

    public function destroyVehicle(Vehicle $vehicle): JsonResponse
    {
        if ($vehicle->trips()->exists()) {
            throw new BusinessRuleException('This vehicle has past trips, so it cannot be deleted. Mark it inactive instead.');
        }

        $vehicle->delete();

        return response()->json(null, 204);
    }
}
