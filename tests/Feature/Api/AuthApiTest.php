<?php

namespace Tests\Feature\Api;

use App\Enums\UserRole;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AuthApiTest extends TestCase
{
    use RefreshDatabase;

    public function test_a_user_can_log_in_with_email_or_phone_and_use_the_token(): void
    {
        $user = User::factory()->create(['email' => 'driver@example.com', 'phone' => '923001234567', 'role' => UserRole::Driver]);

        $token = $this->postJson('/api/v1/login', ['login' => 'driver@example.com', 'password' => 'password'])
            ->assertOk()
            ->assertJsonPath('user.role', 'driver')
            ->json('token');

        $this->withToken($token)->getJson('/api/v1/me')->assertOk()->assertJsonPath('user.id', $user->id);

        // The phone number works too, in any common way of writing it.
        $this->postJson('/api/v1/login', ['login' => '0300 1234567', 'password' => 'password'])->assertOk();
    }

    public function test_wrong_passwords_and_switched_off_accounts_are_refused(): void
    {
        User::factory()->create(['email' => 'a@example.com']);
        User::factory()->create(['email' => 'off@example.com', 'is_active' => false]);

        $this->postJson('/api/v1/login', ['login' => 'a@example.com', 'password' => 'nope'])->assertUnprocessable();
        $this->postJson('/api/v1/login', ['login' => 'off@example.com', 'password' => 'password'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('login');
    }

    public function test_a_munshi_logs_in_to_the_app_only_once_the_admin_allows_it(): void
    {
        $munshi = User::factory()->role(UserRole::Accountant)->create(['email' => 'munshi@example.com']);

        $this->postJson('/api/v1/login', ['login' => 'munshi@example.com', 'password' => 'password'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('login');

        $munshi->update(['app_access' => true]);

        $this->postJson('/api/v1/login', ['login' => 'munshi@example.com', 'password' => 'password'])
            ->assertOk()
            ->assertJsonPath('user.role', 'accountant')
            ->assertJsonPath('user.app_access', true);
    }

    public function test_the_api_needs_a_token(): void
    {
        $this->getJson('/api/v1/orders')->assertUnauthorized();
        $this->getJson('/api/v1/driver/tasks')->assertUnauthorized();
    }

    public function test_logging_out_deletes_the_token(): void
    {
        $user = User::factory()->create();
        $token = $user->createToken('mobile')->plainTextToken;

        $this->withToken($token)->postJson('/api/v1/logout')->assertOk();

        $this->assertSame(0, $user->tokens()->count());
    }

    public function test_each_role_only_reaches_its_own_part_of_the_api(): void
    {
        Sanctum::actingAs(User::factory()->role(UserRole::Driver)->create());
        $this->getJson('/api/v1/driver/tasks')->assertOk();
        $this->getJson('/api/v1/orders')->assertForbidden();
        $this->getJson('/api/v1/payments/outstanding')->assertForbidden();

        Sanctum::actingAs(User::factory()->role(UserRole::Accountant)->create());
        $this->getJson('/api/v1/payments/outstanding')->assertOk();
        $this->getJson('/api/v1/customers')->assertOk();
        $this->getJson('/api/v1/reports/summary')->assertOk();
        $this->getJson('/api/v1/orders')->assertForbidden();
        $this->postJson('/api/v1/customers', [])->assertForbidden();

        Sanctum::actingAs(User::factory()->role(UserRole::Manager)->create());
        $this->getJson('/api/v1/orders')->assertOk();
        $this->getJson('/api/v1/stock')->assertOk();
    }
}
