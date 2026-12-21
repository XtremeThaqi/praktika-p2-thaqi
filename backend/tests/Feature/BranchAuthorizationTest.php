<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Branch;
use App\Models\StaffMembership;
use App\Models\Station;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class BranchAuthorizationTest extends TestCase
{
    use RefreshDatabase;

    private function member(User $user, Branch $branch, string $role, bool $active = true): StaffMembership
    {
        return StaffMembership::factory()->create(['user_id' => $user->id, 'branch_id' => $branch->id, 'role' => $role, 'is_active' => $active]);
    }

    public function test_customer_and_inactive_staff_cannot_access_staff_branches(): void
    {
        $branch = Branch::factory()->create();
        $customer = User::factory()->create();
        $this->actingAs($customer)->getJson('/api/staff/branches')->assertForbidden();
        $this->actingAs($customer)->getJson("/api/staff/branches/{$branch->id}/context")->assertNotFound();
        $this->member($customer, $branch, StaffMembership::ROLE_KITCHEN, false);
        $this->actingAs($customer)->getJson('/api/staff/branches')->assertForbidden();
        $this->actingAs($customer)->getJson("/api/staff/branches/{$branch->id}/context")->assertNotFound();
    }

    public function test_manager_is_scoped_to_own_branch_and_cannot_change_another_branch(): void
    {
        $a = Branch::factory()->create();
        $b = Branch::factory()->create();
        $manager = User::factory()->create();
        $target = User::factory()->create();
        $this->member($manager, $a, StaffMembership::ROLE_MANAGER);

        $this->actingAs($manager)->getJson('/api/staff/branches')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.id', $a->id);
        $this->actingAs($manager)->getJson("/api/staff/branches/{$a->id}/context")->assertOk()->assertJsonPath('data.role', 'manager')->assertJsonPath('data.station_count', 0);
        Station::factory()->create(['branch_id' => $a->id]);
        Station::factory()->create(['branch_id' => $a->id, 'is_active' => false]);
        $this->actingAs($manager)->getJson("/api/staff/branches/{$a->id}/context")->assertJsonPath('data.station_count', 1);
        $this->actingAs($manager)->getJson("/api/staff/branches/{$b->id}/context")->assertNotFound();
        $this->actingAs($manager)->getJson("/api/staff/branches/{$b->id}/memberships")->assertNotFound();
        $this->actingAs($manager)->postJson("/api/staff/branches/{$b->id}/memberships", ['user_id' => $target->id, 'role' => 'kitchen'])->assertNotFound();
        $this->assertDatabaseMissing('staff_memberships', ['user_id' => $target->id, 'branch_id' => $b->id]);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_kitchen_pickup_and_multi_branch_memberships_get_only_authorized_context(): void
    {
        $a = Branch::factory()->create();
        $b = Branch::factory()->create();
        $c = Branch::factory()->create();
        $user = User::factory()->create();
        $this->member($user, $a, StaffMembership::ROLE_KITCHEN);
        $this->member($user, $b, StaffMembership::ROLE_PICKUP);

        $this->actingAs($user)->getJson('/api/staff/branches')->assertOk()->assertJsonCount(2, 'data');
        $this->actingAs($user)->getJson("/api/staff/branches/{$a->id}/context")->assertOk()->assertJsonPath('data.role', 'kitchen');
        $this->actingAs($user)->getJson("/api/staff/branches/{$b->id}/context")->assertOk()->assertJsonPath('data.role', 'pickup');
        $this->actingAs($user)->getJson("/api/staff/branches/{$c->id}/context")->assertNotFound();
        $this->actingAs($user)->getJson("/api/staff/branches/{$a->id}/memberships")->assertNotFound();
        $this->actingAs($user)->postJson("/api/staff/branches/{$a->id}/memberships", ['user_id' => $user->id, 'role' => 'manager'])->assertNotFound();
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_manager_can_assign_and_deactivate_staff_with_audit_but_cannot_escalate(): void
    {
        $branch = Branch::factory()->create();
        $manager = User::factory()->create();
        $target = User::factory()->create();
        $this->member($manager, $branch, StaffMembership::ROLE_MANAGER);

        $url = "/api/staff/branches/{$branch->id}/memberships";
        $this->actingAs($manager)->postJson($url, ['user_id' => $target->id, 'role' => 'kitchen'])->assertCreated()->assertJsonPath('data.role', 'kitchen');
        $membership = StaffMembership::where('branch_id', $branch->id)->where('user_id', $target->id)->firstOrFail();
        $this->actingAs($manager)->getJson($url)->assertOk()->assertJsonCount(2, 'data');
        $this->actingAs($manager)->patchJson("$url/{$membership->id}", ['is_active' => false])->assertOk()->assertJsonPath('data.is_active', false);
        $this->actingAs($target)->getJson("/api/staff/branches/{$branch->id}/context")->assertNotFound();
        $this->actingAs($manager)->postJson($url, ['user_id' => $target->id, 'role' => 'pickup'])->assertCreated()->assertJsonPath('data.id', $membership->id);
        $this->assertDatabaseCount('staff_memberships', 2);
        $this->assertSame(3, AuditLog::count());
        $this->assertSame('staff_assigned', AuditLog::first()->action);
        $this->assertSame('staff_deactivated', AuditLog::orderBy('id')->skip(1)->first()->action);
        $this->assertSame('pickup', AuditLog::latest('id')->first()->after_state['role']);

        $this->actingAs($manager)->postJson($url, ['user_id' => $manager->id, 'role' => 'kitchen'])->assertForbidden();
        $this->actingAs($manager)->postJson($url, ['user_id' => $target->id, 'role' => 'manager'])->assertUnprocessable();
        $this->actingAs($manager)->postJson($url, ['user_id' => $target->id, 'role' => 'administrator'])->assertUnprocessable();
        $this->actingAs($manager)->postJson($url, ['user_id' => $target->id, 'role' => 'kitchen', 'is_platform_admin' => true])->assertUnprocessable();
        $this->assertFalse($target->fresh()->is_platform_admin);
        $this->assertSame(3, AuditLog::count());
    }

    public function test_manager_cannot_modify_manager_or_privileged_target_or_manipulated_membership_id(): void
    {
        $a = Branch::factory()->create();
        $b = Branch::factory()->create();
        $manager = User::factory()->create();
        $admin = User::factory()->create();
        $admin->forceFill(['is_platform_admin' => true])->save();
        $this->member($manager, $a, StaffMembership::ROLE_MANAGER);
        $other = $this->member(User::factory()->create(), $b, StaffMembership::ROLE_KITCHEN);
        $this->actingAs($manager)->patchJson("/api/staff/branches/{$a->id}/memberships/{$other->id}", ['is_active' => false])->assertNotFound();
        $this->actingAs($manager)->postJson("/api/staff/branches/{$a->id}/memberships", ['user_id' => $admin->id, 'role' => 'pickup'])->assertForbidden();
        $self = StaffMembership::where('user_id', $manager->id)->firstOrFail();
        $this->actingAs($manager)->patchJson("/api/staff/branches/{$a->id}/memberships/{$self->id}", ['is_active' => false])->assertForbidden();
        $this->assertTrue($self->fresh()->is_active);
        $this->assertTrue($other->fresh()->is_active);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_administrator_can_provision_manager_and_access_all_branches(): void
    {
        $branch = Branch::factory()->create();
        Branch::factory()->create();
        $admin = User::factory()->create();
        $admin->forceFill(['is_platform_admin' => true])->save();
        $target = User::factory()->create();
        $this->actingAs($admin)->getJson('/api/staff/branches')->assertOk()->assertJsonCount(2, 'data');
        $this->actingAs($admin)->postJson("/api/staff/branches/{$branch->id}/memberships", ['user_id' => $target->id, 'role' => 'manager'])->assertCreated();
        $this->assertDatabaseHas('staff_memberships', ['user_id' => $target->id, 'branch_id' => $branch->id, 'role' => 'manager']);
        $this->assertDatabaseHas('audit_logs', ['actor_user_id' => $admin->id, 'branch_id' => $branch->id, 'action' => 'staff_assigned']);
    }
}
