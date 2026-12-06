<?php

namespace Tests\Feature;

use App\Http\Controllers\Api\StaffMembershipController;
use App\Models\AuditLog;
use App\Models\Branch;
use App\Models\StaffMembership;
use App\Models\Station;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * The four guarantees of the manager's staff screen, each tested through the API
 * a modified browser could call directly.
 */
class StaffManagementGuaranteesTest extends TestCase
{
    use RefreshDatabase;

    private function member(User $user, Branch $branch, string $role, bool $active = true): StaffMembership
    {
        return StaffMembership::factory()->create(['user_id' => $user->id, 'branch_id' => $branch->id, 'role' => $role, 'is_active' => $active]);
    }

    private function url(Branch $branch, ?StaffMembership $membership = null): string
    {
        return "/api/staff/branches/{$branch->id}/memberships".($membership ? "/{$membership->id}" : '');
    }

    public function test_a_manager_manages_staff_only_in_their_own_branches_even_with_another_branchs_ids(): void
    {
        [$own, $second, $foreign] = Branch::factory()->count(3)->create()->all();
        $manager = User::factory()->create();
        $this->member($manager, $own, StaffMembership::ROLE_MANAGER);
        $this->member($manager, $second, StaffMembership::ROLE_MANAGER);
        $this->member($manager, $foreign, StaffMembership::ROLE_KITCHEN); // staff there, but not its manager
        $foreignCook = $this->member(User::factory()->create(['email' => 'cook@example.test']), $foreign, StaffMembership::ROLE_KITCHEN);
        $ownCook = $this->member(User::factory()->create(), $own, StaffMembership::ROLE_KITCHEN);
        $newcomer = User::factory()->create(['email' => 'new@example.test']);
        $foreignStation = Station::factory()->create(['branch_id' => $foreign->id]);

        // Both managed branches work.
        $this->actingAs($manager)->getJson($this->url($own))->assertOk();
        $this->actingAs($manager)->getJson($this->url($second))->assertOk();

        // The other branch is invisible: list, add by id or email, and change.
        $this->actingAs($manager)->getJson($this->url($foreign))->assertNotFound();
        $this->actingAs($manager)->postJson($this->url($foreign), ['user_id' => $newcomer->id, 'role' => 'pickup'])->assertNotFound();
        $this->actingAs($manager)->postJson($this->url($foreign), ['email' => 'new@example.test', 'role' => 'pickup'])->assertNotFound();
        $this->actingAs($manager)->patchJson($this->url($foreign, $foreignCook), ['is_active' => false])->assertNotFound();

        // Another branch's membership id through an own-branch URL.
        $this->actingAs($manager)->patchJson($this->url($own, $foreignCook), ['role' => 'pickup'])->assertNotFound();
        // Another branch's station on an own-branch member.
        $this->actingAs($manager)->patchJson($this->url($own, $ownCook), ['station_id' => $foreignStation->id])
            ->assertUnprocessable()->assertJsonValidationErrors(['station_id']);

        $this->assertTrue($foreignCook->fresh()->is_active);
        $this->assertSame(StaffMembership::ROLE_KITCHEN, $foreignCook->fresh()->role);
        $this->assertNull($ownCook->fresh()->station_id);
        $this->assertDatabaseMissing('staff_memberships', ['user_id' => $newcomer->id]);
        $this->assertDatabaseCount('audit_logs', 0);

        // Losing the manager role takes the access away at once.
        StaffMembership::where('user_id', $manager->id)->where('branch_id', $second->id)->update(['is_active' => false]);
        $this->actingAs($manager)->getJson($this->url($second))->assertNotFound();
    }

    public function test_a_manager_cannot_grant_administrator_or_manager_rights(): void
    {
        $branch = Branch::factory()->create();
        $manager = User::factory()->create();
        $this->member($manager, $branch, StaffMembership::ROLE_MANAGER);
        $target = User::factory()->create(['email' => 'target@example.test']);
        $cook = $this->member(User::factory()->create(), $branch, StaffMembership::ROLE_KITCHEN);

        foreach ([
            ['user_id' => $target->id, 'role' => 'kitchen', 'is_platform_admin' => true],
            ['email' => 'target@example.test', 'role' => 'kitchen', 'is_platform_admin' => true],
            ['user_id' => $target->id, 'role' => 'admin'],
            ['user_id' => $target->id, 'role' => 'administrator'],
            ['user_id' => $target->id, 'role' => 'manager'],
            ['email' => 'target@example.test', 'role' => 'manager'],
        ] as $body) {
            $this->actingAs($manager)->postJson($this->url($branch), $body)->assertUnprocessable();
        }
        foreach ([['is_platform_admin' => true], ['role' => 'admin'], ['role' => 'manager']] as $body) {
            $this->actingAs($manager)->patchJson($this->url($branch, $cook), $body)->assertUnprocessable();
        }

        $this->assertFalse($target->fresh()->is_platform_admin);
        $this->assertFalse($cook->user->fresh()->is_platform_admin);
        $this->assertSame(StaffMembership::ROLE_KITCHEN, $cook->fresh()->role);
        $this->assertDatabaseMissing('staff_memberships', ['user_id' => $target->id]);
        $this->assertSame(0, User::where('is_platform_admin', true)->count(), 'No administrator was created.');
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_the_last_manager_of_a_branch_cannot_remove_or_downgrade_themselves(): void
    {
        $branch = Branch::factory()->create();
        $manager = User::factory()->create(['email' => 'only-manager@example.test']);
        $own = $this->member($manager, $branch, StaffMembership::ROLE_MANAGER);
        $this->assertSame(1, StaffMembership::where('branch_id', $branch->id)->where('role', 'manager')->where('is_active', true)->count());

        $this->actingAs($manager)->patchJson($this->url($branch, $own), ['is_active' => false])->assertForbidden();
        $this->actingAs($manager)->patchJson($this->url($branch, $own), ['role' => 'kitchen'])->assertForbidden();
        $this->actingAs($manager)->patchJson($this->url($branch, $own), ['role' => 'pickup'])->assertForbidden();
        $this->actingAs($manager)->postJson($this->url($branch), ['user_id' => $manager->id, 'role' => 'kitchen'])->assertForbidden();
        $this->actingAs($manager)->postJson($this->url($branch), ['email' => 'only-manager@example.test', 'role' => 'pickup'])
            ->assertUnprocessable()->assertJsonPath('errors.email.0', StaffMembershipController::EMAIL_NOT_ADDED);

        $fresh = $own->fresh();
        $this->assertSame(StaffMembership::ROLE_MANAGER, $fresh->role);
        $this->assertTrue($fresh->is_active);
        $this->assertDatabaseCount('audit_logs', 0);

        // A second manager cannot remove or downgrade them either, so a branch is
        // never left without its manager by a manager's action.
        $other = User::factory()->create();
        $this->member($other, $branch, StaffMembership::ROLE_MANAGER);
        $this->actingAs($other)->patchJson($this->url($branch, $own), ['is_active' => false])->assertForbidden();
        $this->assertTrue($own->fresh()->is_active);
    }

    public function test_adding_by_email_gives_the_same_response_whether_or_not_an_account_exists(): void
    {
        $branch = Branch::factory()->create();
        $manager = User::factory()->create();
        $this->member($manager, $branch, StaffMembership::ROLE_MANAGER);
        $admin = User::factory()->create(['email' => 'admin@example.test']);
        $admin->forceFill(['is_platform_admin' => true])->save();
        $this->member(User::factory()->create(['email' => 'boss@example.test']), $branch, StaffMembership::ROLE_MANAGER);

        $responses = [];
        foreach (['never-registered@example.test', 'NEVER-registered@example.test', 'admin@example.test', 'boss@example.test'] as $email) {
            $response = $this->actingAs($manager)->postJson($this->url($branch), ['email' => $email, 'role' => 'pickup']);
            $responses[] = [$response->status(), $response->getContent()];
        }

        $this->assertSame([422], array_values(array_unique(array_column($responses, 0))));
        $this->assertCount(1, array_unique(array_column($responses, 1)), 'The body must be byte-identical for every refused address.');
        $this->assertStringNotContainsString('exist', strtolower($responses[0][1]));
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_every_role_station_and_access_change_is_in_the_audit_log(): void
    {
        $branch = Branch::factory()->create();
        $station = Station::factory()->create(['branch_id' => $branch->id]);
        $manager = User::factory()->create();
        $this->member($manager, $branch, StaffMembership::ROLE_MANAGER);
        $admin = User::factory()->create();
        $admin->forceFill(['is_platform_admin' => true])->save();
        $person = User::factory()->create(['email' => 'person@example.test']);

        $id = $this->actingAs($manager)->postJson($this->url($branch), ['email' => 'person@example.test', 'role' => 'pickup'])->assertCreated()->json('data.id');
        $membership = StaffMembership::findOrFail($id);
        $this->actingAs($manager)->patchJson($this->url($branch, $membership), ['role' => 'kitchen'])->assertOk();
        $this->actingAs($manager)->patchJson($this->url($branch, $membership), ['station_id' => $station->id])->assertOk();
        $this->actingAs($manager)->patchJson($this->url($branch, $membership), ['station_id' => $station->id])->assertOk(); // no change
        $this->actingAs($manager)->patchJson($this->url($branch, $membership), ['is_active' => false])->assertOk();
        $this->actingAs($manager)->patchJson($this->url($branch, $membership), ['is_active' => true])->assertOk();
        $this->actingAs($admin)->patchJson($this->url($branch, $membership), ['role' => 'manager'])->assertOk();

        $logs = AuditLog::where('subject_type', 'staff_membership')->orderBy('id')->get();
        $this->assertSame(
            ['staff_assigned', 'staff_updated', 'staff_updated', 'staff_deactivated', 'staff_updated', 'staff_updated'],
            $logs->pluck('action')->all(),
            'Six changes, six entries; the save that changed nothing wrote none.'
        );
        $this->assertSame(
            [[null, 'pickup'], ['pickup', 'kitchen'], ['kitchen', 'kitchen'], ['kitchen', 'kitchen'], ['kitchen', 'kitchen'], ['kitchen', 'manager']],
            $logs->map(fn (AuditLog $log) => [$log->before_state['role'] ?? null, $log->after_state['role']])->all()
        );
        $this->assertSame([$manager->id, $manager->id, $manager->id, $manager->id, $manager->id, $admin->id], $logs->pluck('actor_user_id')->all());
        $this->assertSame($station->id, $logs[2]->after_state['station_id']);
        $this->assertNull($logs[5]->after_state['station_id'], 'A manager has no kitchen station.');
        $this->assertTrue($logs->every(fn (AuditLog $log) => $log->branch_id === $branch->id && $log->subject_id === $membership->id));
        $this->assertSame($person->id, $logs[0]->after_state['user_id']);
    }
}
