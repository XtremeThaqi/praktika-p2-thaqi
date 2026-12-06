<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Branch;
use App\Models\StaffMembership;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class AdminUserManagementTest extends TestCase
{
    use RefreshDatabase;

    private const PASSWORD = 'correct horse battery';

    private function admin(string $email = 'admin@example.test'): User
    {
        $user = User::factory()->create(['email' => $email, 'name' => 'Ada Admin']);
        $user->forceFill(['is_platform_admin' => true])->save();

        return $user;
    }

    private function signIn(string $email, string $password = self::PASSWORD)
    {
        // Sign-in needs the stateful SPA session, as from the frontend.
        config()->set('sanctum.stateful', ['127.0.0.1:5173', 'localhost:5173']);

        return $this->withHeader('Origin', 'http://localhost:5173')->postJson('/api/auth/login', ['email' => $email, 'password' => $password]);
    }

    public function test_the_migration_is_additive_and_every_existing_account_stays_active(): void
    {
        $this->assertTrue(Schema::hasColumn('users', 'suspended_at'));
        $user = User::factory()->create();
        $this->assertNull($user->fresh()->suspended_at);
    }

    public function test_the_migration_rolls_back_and_reapplies_cleanly(): void
    {
        $user = User::factory()->create(['name' => 'Kept Account']);
        $user->forceFill(['suspended_at' => now()])->save();
        $migration = require database_path('migrations/2026_12_06_000002_add_suspended_at_to_users_table.php');

        $migration->down();
        $this->assertFalse(Schema::hasColumn('users', 'suspended_at'));
        $this->assertDatabaseHas('users', ['id' => $user->id, 'name' => 'Kept Account']);

        $migration->up();
        $this->assertTrue(Schema::hasColumn('users', 'suspended_at'));
        $this->assertNull($user->fresh()->suspended_at, 'Reapplying leaves every account active.');
    }

    public function test_an_administrator_lists_and_filters_accounts_without_private_fields(): void
    {
        $admin = $this->admin();
        $branch = Branch::factory()->create(['name' => 'Qendra']);
        $cook = User::factory()->create(['name' => 'Besa Cook', 'email' => 'besa@example.test']);
        StaffMembership::factory()->create(['user_id' => $cook->id, 'branch_id' => $branch->id, 'role' => 'kitchen', 'is_active' => true]);
        $former = User::factory()->create(['name' => 'Former Staff']);
        StaffMembership::factory()->create(['user_id' => $former->id, 'branch_id' => $branch->id, 'role' => 'pickup', 'is_active' => false]);
        $suspended = User::factory()->create(['name' => 'Zana Suspended']);
        $suspended->forceFill(['suspended_at' => now()])->save();

        $data = $this->actingAs($admin)->getJson('/api/admin/users')->assertOk()->json();
        $this->assertSame(4, $data['meta']['total']);
        $this->assertSame(['Ada Admin', 'Besa Cook', 'Former Staff', 'Zana Suspended'], array_column($data['data'], 'name'));
        $this->assertSame(['id', 'name', 'email', 'is_platform_admin', 'suspended_at', 'created_at', 'memberships'], array_keys($data['data'][0]));
        $this->assertSame([['branch_id' => $branch->id, 'branch_name' => 'Qendra', 'restaurant_name' => $branch->restaurant->name, 'role' => 'kitchen']], $data['data'][1]['memberships']);
        $this->assertSame([], $data['data'][2]['memberships'], 'Inactive memberships are not listed.');

        $names = fn (string $query) => array_column($this->actingAs($admin)->getJson("/api/admin/users?{$query}")->assertOk()->json('data'), 'name');
        $this->assertSame(['Besa Cook'], $names('search=besa@'));
        $this->assertSame(['Zana Suspended'], $names('status=suspended'));
        $this->assertSame(['Ada Admin', 'Besa Cook', 'Former Staff'], $names('status=active'));
        $this->assertSame(['Ada Admin'], $names('type=admin'));
        $this->assertSame(['Besa Cook'], $names('type=staff'));
        $this->assertSame(['Former Staff', 'Zana Suspended'], $names('type=customer'));
        $this->assertSame([], $names('search=%25'), 'Wildcards are matched literally.');
        $this->actingAs($admin)->getJson('/api/admin/users?status=deleted')->assertUnprocessable();

        $json = $this->actingAs($admin)->getJson('/api/admin/users')->getContent();
        $this->assertStringNotContainsString('password', $json);
        $this->assertStringNotContainsString('remember_token', $json);
    }

    public function test_suspending_needs_a_reason_is_audited_and_blocks_sign_in(): void
    {
        $admin = $this->admin();
        $customer = User::factory()->create(['email' => 'customer@example.test', 'password' => self::PASSWORD]);

        $this->actingAs($admin)->postJson("/api/admin/users/{$customer->id}/suspend", [])->assertUnprocessable()->assertJsonValidationErrors(['reason']);
        $this->actingAs($admin)->postJson("/api/admin/users/{$customer->id}/suspend", ['reason' => 'short'])->assertUnprocessable()->assertJsonValidationErrors(['reason']);
        $this->actingAs($admin)->postJson("/api/admin/users/{$customer->id}/suspend", ['reason' => 'Repeated no-shows.', 'is_platform_admin' => true])->assertUnprocessable()->assertJsonValidationErrors(['request']);
        $this->assertNull($customer->fresh()->suspended_at);

        $this->actingAs($admin)->postJson("/api/admin/users/{$customer->id}/suspend", ['reason' => '  Repeated no-shows. '])
            ->assertOk()->assertJsonPath('data.id', $customer->id);
        $this->assertNotNull($customer->fresh()->suspended_at);
        $audit = AuditLog::sole();
        $this->assertSame(['user_suspended', 'user', $customer->id, $admin->id], [$audit->action, $audit->subject_type, $audit->subject_id, $audit->actor_user_id]);
        $this->assertSame('Repeated no-shows.', $audit->after_state['reason']);
        $this->actingAs($admin)->postJson("/api/admin/users/{$customer->id}/suspend", ['reason' => 'Repeated no-shows.'])->assertUnprocessable();

        auth()->forgetGuards();
        $this->signIn('customer@example.test', 'wrong password!!')->assertUnauthorized();
        $this->signIn('customer@example.test')->assertForbidden()->assertJsonPath('code', 'account_suspended');
        $this->assertGuest('web');
    }

    public function test_a_suspended_account_is_signed_out_of_its_open_session(): void
    {
        $branch = Branch::factory()->create();
        $cook = User::factory()->create();
        StaffMembership::factory()->create(['user_id' => $cook->id, 'branch_id' => $branch->id, 'role' => 'kitchen', 'is_active' => true]);
        $this->actingAs($cook)->getJson('/api/auth/me')->assertOk();

        $cook->forceFill(['suspended_at' => now()])->save();

        $this->actingAs($cook)->getJson('/api/auth/me')->assertUnauthorized()->assertJsonPath('code', 'account_suspended');
        $this->actingAs($cook)->getJson("/api/kitchen/branches/{$branch->id}/orders")->assertUnauthorized();
        $this->actingAs($cook)->postJson('/api/orders', [])->assertUnauthorized();
        $this->actingAs($cook)->postJson('/api/broadcasting/auth', ['channel_name' => "private-users.{$cook->id}", 'socket_id' => '1.1'])->assertUnauthorized();
        // Nothing is deleted: the membership is kept for when the account returns.
        $this->assertDatabaseHas('staff_memberships', ['user_id' => $cook->id, 'is_active' => true]);
    }

    public function test_reactivating_restores_sign_in_and_is_audited(): void
    {
        $admin = $this->admin();
        $customer = User::factory()->create(['email' => 'customer@example.test', 'password' => self::PASSWORD]);
        $customer->forceFill(['suspended_at' => now()])->save();

        $this->actingAs($admin)->postJson("/api/admin/users/{$customer->id}/reactivate", ['reason' => 'x'])->assertUnprocessable()->assertJsonValidationErrors(['request']);
        $this->actingAs($admin)->postJson("/api/admin/users/{$customer->id}/reactivate")->assertOk()->assertJsonPath('data.suspended_at', null);
        $this->actingAs($admin)->postJson("/api/admin/users/{$customer->id}/reactivate")->assertUnprocessable();
        $this->assertSame(['user_reactivated'], AuditLog::pluck('action')->all());

        auth()->forgetGuards();
        $this->signIn('customer@example.test')->assertOk();
    }

    public function test_administrators_cannot_be_suspended_and_nobody_can_suspend_themselves(): void
    {
        $admin = $this->admin();
        $other = $this->admin('other-admin@example.test');

        $this->actingAs($admin)->postJson("/api/admin/users/{$admin->id}/suspend", ['reason' => 'Testing self suspension.'])
            ->assertUnprocessable()->assertJsonValidationErrors(['user']);
        $this->actingAs($admin)->postJson("/api/admin/users/{$other->id}/suspend", ['reason' => 'Testing admin suspension.'])
            ->assertUnprocessable()->assertJsonValidationErrors(['user']);

        $this->assertNull($admin->fresh()->suspended_at);
        $this->assertNull($other->fresh()->suspended_at);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_managers_staff_customers_and_guests_cannot_reach_user_administration(): void
    {
        $branch = Branch::factory()->create();
        $manager = User::factory()->create();
        StaffMembership::factory()->create(['user_id' => $manager->id, 'branch_id' => $branch->id, 'role' => 'manager', 'is_active' => true]);
        $customer = User::factory()->create();
        $target = User::factory()->create();

        foreach ([$manager, $customer] as $user) {
            $this->actingAs($user)->getJson('/api/admin/users')->assertForbidden();
            $this->actingAs($user)->postJson("/api/admin/users/{$target->id}/suspend", ['reason' => 'Not allowed to do this.'])->assertForbidden();
            $this->actingAs($user)->postJson("/api/admin/users/{$target->id}/reactivate")->assertForbidden();
        }
        auth()->forgetGuards();
        $this->getJson('/api/admin/users')->assertUnauthorized();
        $this->postJson("/api/admin/users/{$target->id}/suspend", ['reason' => 'Not allowed to do this.'])->assertUnauthorized();

        $this->assertNull($target->fresh()->suspended_at);
        $this->assertDatabaseCount('audit_logs', 0);
    }
}
