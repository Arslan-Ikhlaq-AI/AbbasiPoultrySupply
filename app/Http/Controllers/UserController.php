<?php

namespace App\Http\Controllers;

use App\Enums\UserRole;
use App\Http\Requests\UserRequest;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Support\Activity;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/**
 * Staff accounts and their roles (owner only).
 */
class UserController extends Controller
{
    public function index(Request $request): Response
    {
        return Inertia::render('users/index', [
            'users' => UserResource::collection(User::query()->with('driver')->orderBy('name')->get())->resolve($request),
            'roles' => collect(UserRole::cases())->map(fn (UserRole $role) => ['value' => $role->value, 'label' => $role->label()]),
        ]);
    }

    public function store(UserRequest $request): RedirectResponse
    {
        $user = User::create($request->validated());
        $user->forceFill(['email_verified_at' => now()])->save();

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

        $user->update($data);

        if (! $user->is_active) {
            $user->tokens()->delete(); // signs the mobile app out too
        }

        Activity::log('user.updated', "Updated the login for {$user->name}", $user);
        $this->toast(__(':name updated.', ['name' => $user->name]));

        return to_route('users.index');
    }
}
