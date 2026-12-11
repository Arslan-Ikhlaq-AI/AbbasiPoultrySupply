<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Http\Requests\DriverRequest;
use App\Http\Requests\VehicleRequest;
use App\Http\Resources\DriverResource;
use App\Http\Resources\VehicleResource;
use App\Models\Driver;
use App\Models\User;
use App\Models\Vehicle;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Configuration: drivers (with their app login) and vehicles, each on its own page.
 * Pairing them for a day happens on the assignments page.
 */
class FleetController extends Controller
{
    /** Configuration → Drivers: everyone who drives for us, with their app login. */
    public function drivers(Request $request): Response
    {
        $drivers = Driver::query()->with('user')->withCount('trips')->orderByDesc('is_active')->orderBy('name')->get();

        return Inertia::render('fleet/drivers', [
            'drivers' => $drivers->map(fn (Driver $driver) => [
                ...(new DriverResource($driver))->resolve($request),
                'trips_count' => $driver->trips_count,
            ])->values(),
        ]);
    }

    /** Configuration → Vehicles: every vehicle we have. */
    public function vehicles(Request $request): Response
    {
        $vehicles = Vehicle::query()->withCount('trips')->orderByDesc('is_active')->orderBy('name')->get();

        return Inertia::render('fleet/vehicles', [
            'vehicles' => $vehicles->map(fn (Vehicle $vehicle) => [
                ...(new VehicleResource($vehicle))->resolve($request),
                'trips_count' => $vehicle->trips_count,
            ])->values(),
        ]);
    }

    public function storeDriver(DriverRequest $request): RedirectResponse
    {
        $driver = DB::transaction(function () use ($request) {
            $driver = Driver::create(Arr::except($request->validated(), ['login_email', 'login_password']));
            $this->syncLogin($driver, $request);

            return $driver;
        });

        $this->toast(__(':name added.', ['name' => $driver->name]));

        return to_route('drivers.index');
    }

    public function updateDriver(DriverRequest $request, Driver $driver): RedirectResponse
    {
        DB::transaction(function () use ($request, $driver) {
            $driver->update(Arr::except($request->validated(), ['login_email', 'login_password']));
            $this->syncLogin($driver, $request);
        });

        $this->toast(__(':name updated.', ['name' => $driver->name]));

        return to_route('drivers.index');
    }

    public function destroyDriver(Driver $driver): RedirectResponse
    {
        if ($driver->trips()->exists()) {
            $this->toast(__(':name has past trips, so it cannot be deleted. Mark it inactive instead.', ['name' => $driver->name]), 'error');

            return to_route('drivers.index');
        }

        $driver->user?->delete();
        $driver->delete();

        $this->toast(__(':name deleted.', ['name' => $driver->name]));

        return to_route('drivers.index');
    }

    public function storeVehicle(VehicleRequest $request): RedirectResponse
    {
        $vehicle = Vehicle::create($request->validated());

        $this->toast(__(':plate_number added.', ['plate_number' => $vehicle->plate_number]));

        return to_route('vehicles.index');
    }

    public function updateVehicle(VehicleRequest $request, Vehicle $vehicle): RedirectResponse
    {
        $vehicle->update($request->validated());

        $this->toast(__(':plate_number updated.', ['plate_number' => $vehicle->plate_number]));

        return to_route('vehicles.index');
    }

    public function destroyVehicle(Vehicle $vehicle): RedirectResponse
    {
        if ($vehicle->trips()->exists()) {
            $this->toast(__(':plate_number has past trips, so it cannot be deleted. Mark it inactive instead.', ['plate_number' => $vehicle->plate_number]), 'error');

            return to_route('vehicles.index');
        }

        $vehicle->delete();

        $this->toast(__(':plate_number deleted.', ['plate_number' => $vehicle->plate_number]));

        return to_route('vehicles.index');
    }

    /**
     * Create or update the driver's login for the mobile app.
     * A new login needs both an email and a password.
     */
    private function syncLogin(Driver $driver, DriverRequest $request): void
    {
        $email = $request->validated('login_email');
        $password = $request->validated('login_password');

        if ($driver->user) {
            $driver->user->update(array_filter([
                'name' => $driver->name,
                'email' => $email,
                'phone' => $driver->phone,
                'password' => $password,
            ]) + ['is_active' => $driver->is_active]);

            return;
        }

        if ($email && $password) {
            $user = User::create([
                'name' => $driver->name,
                'email' => $email,
                'phone' => $driver->phone,
                'password' => $password,
                'role' => UserRole::Driver,
                'is_active' => $driver->is_active,
            ]);

            $user->forceFill(['email_verified_at' => now()])->save();
            $driver->update(['user_id' => $user->id]);
        }
    }
}
