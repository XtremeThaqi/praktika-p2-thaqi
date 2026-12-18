<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\StaffMembership;
use App\Models\User;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Hash;
use Tests\TestCase;

class AuthenticationTest extends TestCase
{
    use RefreshDatabase;

    private function stateful(): static
    {
        config()->set('sanctum.stateful', ['127.0.0.1:5173', 'localhost:5173']);

        return $this->withHeader('Origin', 'http://localhost:5173');
    }

    private function registration(array $overrides = []): array
    {
        return array_merge([
            'name' => 'New Customer',
            'email' => '  CUSTOMER@EXAMPLE.COM  ',
            'password' => 'CorrectHorse123!',
            'password_confirmation' => 'CorrectHorse123!',
        ], $overrides);
    }

    public function test_customer_registration_hashes_password_and_returns_safe_profile(): void
    {
        $this->stateful()->postJson('/api/auth/register', $this->registration())
            ->assertCreated()
            ->assertJsonPath('data.email', 'customer@example.com')
            ->assertJsonPath('data.is_platform_admin', false)
            ->assertJsonPath('data.memberships', [])
            ->assertJsonMissingPath('data.password');

        $user = User::where('email', 'customer@example.com')->firstOrFail();
        $this->assertTrue(Hash::check('CorrectHorse123!', $user->password));
        $this->assertNotSame('CorrectHorse123!', $user->password);
        $this->assertDatabaseCount('staff_memberships', 0);
    }

    public function test_duplicate_invalid_and_privileged_registration_data_are_rejected_without_changes(): void
    {
        User::factory()->create(['email' => 'customer@example.com']);
        $this->stateful()->postJson('/api/auth/register', $this->registration())->assertUnprocessable()->assertJsonValidationErrors('email');
        $this->stateful()->postJson('/api/auth/register', $this->registration(['email' => 'new@example.com', 'password' => 'short', 'password_confirmation' => 'short']))
            ->assertUnprocessable()->assertJsonValidationErrors('password');
        foreach ([['is_platform_admin' => true], ['role' => StaffMembership::ROLE_MANAGER], ['branch_id' => 1], ['staff_memberships' => [['branch_id' => 1, 'role' => 'manager']]]] as $privilege) {
            $this->stateful()->postJson('/api/auth/register', $this->registration(array_merge(['email' => fake()->unique()->safeEmail()], $privilege)))
                ->assertUnprocessable()->assertJsonValidationErrors('request');
        }
        $this->assertDatabaseCount('users', 1);
        $this->assertDatabaseCount('staff_memberships', 0);
    }

    public function test_login_me_and_logout_use_the_session_and_hide_sensitive_fields(): void
    {
        User::factory()->create(['email' => 'member@example.com', 'password' => 'CorrectHorse123!']);
        $this->stateful()->postJson('/api/auth/login', ['email' => ' MEMBER@EXAMPLE.COM ', 'password' => 'CorrectHorse123!'])
            ->assertOk()->assertJsonPath('data.email', 'member@example.com')->assertJsonMissingPath('data.password');
        $this->stateful()->getJson('/api/auth/me')->assertOk()->assertJsonStructure(['data' => ['id', 'name', 'email', 'is_platform_admin', 'memberships']])
            ->assertJsonMissingPath('data.password')->assertJsonMissingPath('data.remember_token');
        $this->stateful()->postJson('/api/auth/logout')->assertNoContent();
        $this->stateful()->getJson('/api/auth/me')->assertOk()->assertExactJson(['data' => null]);
    }

    public function test_invalid_credentials_are_generic_and_rate_limited(): void
    {
        User::factory()->create(['email' => 'known@example.com', 'password' => 'CorrectHorse123!']);
        $known = $this->stateful()->postJson('/api/auth/login', ['email' => 'known@example.com', 'password' => 'incorrect'])->assertUnauthorized()->json('message');
        $unknown = $this->stateful()->postJson('/api/auth/login', ['email' => 'absent@example.com', 'password' => 'incorrect'])->assertUnauthorized()->json('message');
        $this->assertSame($known, $unknown);
        for ($attempt = 0; $attempt < 4; $attempt++) {
            $this->stateful()->postJson('/api/auth/login', ['email' => 'known@example.com', 'password' => 'incorrect'])->assertUnauthorized();
        }
        $this->stateful()->postJson('/api/auth/login', ['email' => 'known@example.com', 'password' => 'incorrect'])->assertStatus(429);
    }

    public function test_visitor_cannot_access_protected_routes_and_non_stateful_login_cannot_create_session(): void
    {
        $this->getJson('/api/auth/me')->assertOk()->assertExactJson(['data' => null]);
        $this->getJson('/api/staff/branches')->assertUnauthorized();
        $this->getJson('/api/orders')->assertUnauthorized();
        $this->postJson('/api/auth/login', ['email' => 'someone@example.com', 'password' => 'password'])->assertForbidden();
    }

    public function test_stateful_registration_requires_a_real_csrf_token(): void
    {
        $this->app->instance(ValidateCsrfToken::class, new class($this->app, $this->app['encrypter']) extends ValidateCsrfToken
        {
            protected function runningUnitTests(): bool
            {
                return false;
            }
        });

        $this->stateful()->postJson('/api/auth/register', $this->registration())->assertStatus(419);
        $this->stateful()->withSession(['_token' => 'valid-test-token'])
            ->withHeader('X-CSRF-TOKEN', 'valid-test-token')
            ->postJson('/api/auth/register', $this->registration())->assertCreated();
        $this->assertDatabaseCount('users', 1);
    }

    public function test_visitor_cannot_update_profile(): void
    {
        $this->stateful()->patchJson('/api/auth/profile', ['name' => 'Updated Name'])->assertUnauthorized();
    }

    public function test_authenticated_user_can_update_only_their_name_and_keep_access(): void
    {
        $user = User::factory()->create(['name' => 'Original Name', 'email' => 'member@example.com']);
        $branch = Branch::factory()->create();
        $membership = StaffMembership::factory()->create([
            'user_id' => $user->id,
            'branch_id' => $branch->id,
            'role' => StaffMembership::ROLE_MANAGER,
            'is_active' => true,
        ]);
        $this->actingAs($user)->stateful()->patchJson('/api/auth/profile', ['name' => '  Updated Name  '])
            ->assertOk()->assertJsonPath('data.name', 'Updated Name')->assertJsonPath('data.email', 'member@example.com')
            ->assertJsonPath('data.memberships.0.branch_id', $branch->id);
        $this->actingAs($user)->stateful()->getJson('/api/auth/me')->assertJsonPath('data.name', 'Updated Name');
        $this->assertDatabaseHas('users', ['id' => $user->id, 'name' => 'Updated Name']);
        $this->assertDatabaseHas('staff_memberships', ['id' => $membership->id, 'role' => StaffMembership::ROLE_MANAGER, 'is_active' => true]);
    }

    public function test_profile_rejects_privileged_unexpected_and_invalid_fields(): void
    {
        $user = User::factory()->create(['email' => 'member@example.com']);
        foreach ([['email' => 'changed@example.com'], ['is_platform_admin' => true], ['role' => StaffMembership::ROLE_MANAGER], ['branch_id' => 1], ['name' => ''], ['name' => '  '], ['name' => str_repeat('a', 161)]] as $payload) {
            $this->actingAs($user)->stateful()->patchJson('/api/auth/profile', $payload)->assertUnprocessable();
        }
        $this->assertDatabaseHas('users', ['id' => $user->id, 'email' => 'member@example.com', 'is_platform_admin' => false]);
    }

    public function test_platform_administrator_keeps_privileges_after_profile_update(): void
    {
        $user = User::factory()->create(['is_platform_admin' => true, 'email' => 'admin@example.com']);
        $this->actingAs($user)->stateful()->patchJson('/api/auth/profile', ['name' => 'Platform Admin'])->assertOk()->assertJsonPath('data.is_platform_admin', true);
    }
}
