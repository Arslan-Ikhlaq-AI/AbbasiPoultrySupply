<?php

namespace App\Http\Controllers\Api;

use App\Enums\UserRole;
use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Support\PhoneNumber;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;

/**
 * Sign-in for the mobile app and other API clients.
 * The token returned by login is sent on every request:  Authorization: Bearer <token>
 */
class AuthController extends Controller
{
    /**
     * Log in with an email address or a phone number, plus the password.
     */
    public function login(Request $request): JsonResponse
    {
        $data = $request->validate([
            'login' => ['required_without:email', 'nullable', 'string', 'max:255'],
            'email' => ['required_without:login', 'nullable', 'string', 'max:255'],
            'password' => ['required', 'string'],
            'device_name' => ['nullable', 'string', 'max:100'],
        ]);

        $login = trim((string) ($data['login'] ?? $data['email']));

        $user = User::query()
            ->where('email', $login)
            ->when(PhoneNumber::normalize($login), fn ($q, $phone) => $q->orWhere('phone', $phone))
            ->first();

        if (! $user || ! Hash::check($data['password'], $user->password)) {
            throw ValidationException::withMessages(['login' => 'The login or password is wrong.']);
        }

        if (! $user->is_active) {
            throw ValidationException::withMessages(['login' => 'This account has been switched off.']);
        }

        // A Munshi needs the admin to switch the mobile app on for them (Users & roles).
        if ($user->role === UserRole::Accountant && ! $user->app_access) {
            throw ValidationException::withMessages(['login' => 'The mobile app is not switched on for this login. Ask the admin to allow it in Users & roles.']);
        }

        return response()->json([
            'token' => $user->createToken($data['device_name'] ?? 'mobile')->plainTextToken,
            'user' => (new UserResource($user->load('driver')))->resolve($request),
        ]);
    }

    public function me(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();

        return response()->json(['user' => (new UserResource($user->load('driver')))->resolve($request)]);
    }

    public function logout(Request $request): JsonResponse
    {
        /** @var User $user */
        $user = $request->user();
        $user->currentAccessToken()->delete();

        return response()->json(['message' => 'Logged out.']);
    }
}
