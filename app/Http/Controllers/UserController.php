<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Http\Requests\UserRequest;
use App\Http\Resources\UserResource;
use App\Models\Driver;
use App\Models\User;
use App\Support\Activity;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Configuration → Users & roles: every login (super admins, managers,
 * accountants and drivers) and what each may do. Super admin only.
 */
class UserController extends Controller
{
    public function index(Request $request): Response
    {
        // Owners first, then managers, accountants and drivers; by name within each.
        $order = array_flip(UserRole::values());
        $users = User::query()->with('driver')->orderBy('name')->get()
            ->sortBy(fn (User $user) => $order[$user->role->value], SORT_NUMERIC)
            ->values();

        return Inertia::render('users/index', [
            'users' => UserResource::collection($users)->resolve($request),
            'roles' => collect(UserRole::cases())->map(fn (UserRole $role) => ['value' => $role->value, 'label' => $role->label()]),
        ]);
    }

    public function store(UserRequest $request): RedirectResponse
    {
        $user = DB::transaction(function () use ($request) {
            $user = User::create($request->validated());
            $user->forceFill(['email_verified_at' => now()])->save();
            $this->syncDriver($user);

            return $user;
        });

        Activity::log('user.created', "Created the login for {$user->name} ({$user->role->label()})", $user);
        $this->toast(__(':name can now log in.', ['name' => $user->name]));

        return to_route('users.index');
    }

    public function update(UserRequest $request, User $user): RedirectResponse
    {
        $data = array_filter($request->validated(), fn ($value, $key) => $key !== 'password' || filled($value), ARRAY_FILTER_USE_BOTH);

        // The owner cannot lock themselves out.
        if ($user->is($request->user()) && (($data['role'] ?? null) !== UserRole::Admin->value || ! $data['is_active'])) {
            $this->toast(__('You cannot remove your own owner access.'), 'error');

            return to_route('users.index');
        }

        DB::transaction(function () use ($user, $data) {
            $user->update($data);
            $this->syncDriver($user->load('driver'));
        });

        // Switched off, or a Munshi whose app access was taken away: sign the app out.
        if (! $user->is_active || ($user->role === UserRole::Accountant && ! $user->app_access)) {
            $user->tokens()->delete();
        }

        Activity::log('user.updated', "Updated the login for {$user->name}", $user);
        $this->toast(__(':name updated.', ['name' => $user->name]));

        return to_route('users.index');
    }

    /**
     * A driver login comes with a driver profile (for trips and the driver
     * report): made, or an existing one without a login taken over, and kept
     * in step with the login. A login that is no longer a driver lets its
     * profile go (the trips stay).
     */
    private function syncDriver(User $user): void
    {
        $driver = $user->driver;

        if ($user->role !== UserRole::Driver) {
            $driver?->update(['user_id' => null]);

            return;
        }

        $driver ??= Driver::query()->where('phone', $user->phone)->whereNull('user_id')->first() ?? new Driver;

        $driver->fill([
            'name' => $user->name,
            'phone' => $user->phone,
            'user_id' => $user->id,
            'is_active' => $user->is_active,
        ])->save();
    }
}
