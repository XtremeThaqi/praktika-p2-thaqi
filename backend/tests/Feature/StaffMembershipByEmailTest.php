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
 * Managers add staff by the email the person registered with. The answer must
 * never tell a manager whether an address exists or belongs to a privileged account.
 */
class StaffMembershipByEmailTest extends TestCase
{
    use RefreshDatabase;

    private Branch $branch;

    private User $manager;

    private string $url;

    protected function setUp(): void
    {
        parent::setUp();
        $this->branch = Branch::factory()->create();
        $this->manager = User::factory()->create(['email' => 'manager@example.test']);
        $this->member($this->manager, $this->branch, StaffMembership::ROLE_MANAGER);
        $this->url = "/api/staff/branches/{$this->branch->id}/memberships";
    }

    private function member(User $user, Branch $branch, string $role, bool $active = true): StaffMembership
    {
        return StaffMembership::factory()->create(['user_id' => $user->id, 'branch_id' => $branch->id, 'role' => $role, 'is_active' => $active]);
    }

    public function test_a_manager_adds_kitchen_staff_by_email_with_a_station_and_audit(): void
    {
        $cook = User::factory()->create(['email' => 'cook@example.test']);
        $station = Station::factory()->create(['branch_id' => $this->branch->id]);

        $this->actingAs($this->manager)
            ->postJson($this->url, ['email' => '  Cook@Example.TEST ', 'role' => 'kitchen', 'station_id' => $station->id])
            ->assertCreated()
            ->assertJsonPath('data.user_id', $cook->id)
            ->assertJsonPath('data.role', 'kitchen')
            ->assertJsonPath('data.station.id', $station->id);

        $this->assertDatabaseHas('staff_memberships', ['user_id' => $cook->id, 'branch_id' => $this->branch->id, 'role' => 'kitchen', 'is_active' => true]);
        $this->assertSame('staff_assigned', AuditLog::sole()->action);

        $this->actingAs($this->manager)->getJson($this->url)->assertOk()
            ->assertJsonFragment(['email' => 'cook@example.test', 'name' => $cook->name]);
    }

    public function test_adding_an_inactive_person_again_reactivates_the_same_membership(): void
    {
        $runner = User::factory()->create(['email' => 'runner@example.test']);
        $old = $this->member($runner, $this->branch, StaffMembership::ROLE_KITCHEN, false);

        $this->actingAs($this->manager)->postJson($this->url, ['email' => 'runner@example.test', 'role' => 'pickup'])
            ->assertCreated()->assertJsonPath('data.id', $old->id)->assertJsonPath('data.is_active', true);
        $this->assertSame('pickup', $old->fresh()->role);
        $this->assertDatabaseCount('staff_memberships', 2);
    }

    public function test_unknown_privileged_own_and_manager_addresses_get_one_identical_answer(): void
    {
        $admin = User::factory()->create(['email' => 'admin@example.test']);
        $admin->forceFill(['is_platform_admin' => true])->save();
        $otherManager = User::factory()->create(['email' => 'other-manager@example.test']);
        $this->member($otherManager, $this->branch, StaffMembership::ROLE_MANAGER);

        $answers = [];
        foreach (['nobody@example.test', 'admin@example.test', 'manager@example.test', 'other-manager@example.test'] as $email) {
            $response = $this->actingAs($this->manager)->postJson($this->url, ['email' => $email, 'role' => 'kitchen'])
                ->assertUnprocessable()
                ->assertJsonValidationErrors(['email']);
            $answers[] = [$response->status(), $response->json()];
        }

        $this->assertCount(1, array_unique(array_map('serialize', $answers)), 'Every refused address must get the same response.');
        $this->assertSame([StaffMembershipController::EMAIL_NOT_ADDED], $answers[0][1]['errors']['email']);
        $this->assertDatabaseMissing('staff_memberships', ['user_id' => $admin->id]);
        $this->assertSame(StaffMembership::ROLE_MANAGER, StaffMembership::where('user_id', $otherManager->id)->value('role'));
        $this->assertDatabaseCount('staff_memberships', 2);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_managers_cannot_grant_manager_by_email_but_administrators_can(): void
    {
        $person = User::factory()->create(['email' => 'person@example.test']);

        $this->actingAs($this->manager)->postJson($this->url, ['email' => 'person@example.test', 'role' => 'manager'])
            ->assertUnprocessable()->assertJsonValidationErrors(['role']);
        $this->assertDatabaseMissing('staff_memberships', ['user_id' => $person->id]);

        $admin = User::factory()->create();
        $admin->forceFill(['is_platform_admin' => true])->save();
        $this->actingAs($admin)->postJson($this->url, ['email' => 'person@example.test', 'role' => 'manager'])
            ->assertCreated()->assertJsonPath('data.role', 'manager');
    }

    public function test_the_request_needs_exactly_one_of_email_and_user_id_and_no_extra_fields(): void
    {
        $person = User::factory()->create(['email' => 'person@example.test']);

        $this->actingAs($this->manager)->postJson($this->url, ['role' => 'kitchen'])
            ->assertUnprocessable()->assertJsonValidationErrors(['user_id', 'email']);
        $this->actingAs($this->manager)->postJson($this->url, ['email' => 'person@example.test', 'user_id' => $person->id, 'role' => 'kitchen'])
            ->assertUnprocessable()->assertJsonValidationErrors(['user_id']);
        $this->actingAs($this->manager)->postJson($this->url, ['email' => 'not an email', 'role' => 'kitchen'])
            ->assertUnprocessable()->assertJsonValidationErrors(['email']);
        $this->actingAs($this->manager)->postJson($this->url, ['email' => 'person@example.test', 'role' => 'kitchen', 'is_platform_admin' => true])
            ->assertUnprocessable()->assertJsonValidationErrors(['request']);
        $this->actingAs($this->manager)->postJson($this->url, ['email' => 'person@example.test', 'role' => 'pickup', 'station_id' => Station::factory()->create(['branch_id' => $this->branch->id])->id])
            ->assertUnprocessable()->assertJsonValidationErrors(['station_id']);

        $this->assertDatabaseMissing('staff_memberships', ['user_id' => $person->id]);
        $this->assertFalse($person->fresh()->is_platform_admin);
    }

    public function test_other_branches_staff_and_customers_cannot_add_by_email(): void
    {
        $person = User::factory()->create(['email' => 'person@example.test']);
        $otherBranch = Branch::factory()->create();
        $kitchen = User::factory()->create();
        $this->member($kitchen, $this->branch, StaffMembership::ROLE_KITCHEN);

        $this->actingAs($this->manager)->postJson("/api/staff/branches/{$otherBranch->id}/memberships", ['email' => 'person@example.test', 'role' => 'kitchen'])->assertNotFound();
        $this->actingAs($kitchen)->postJson($this->url, ['email' => 'person@example.test', 'role' => 'kitchen'])->assertNotFound();
        $this->actingAs($person)->postJson($this->url, ['email' => 'person@example.test', 'role' => 'kitchen'])->assertNotFound();

        $this->assertDatabaseMissing('staff_memberships', ['user_id' => $person->id]);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_adding_staff_is_rate_limited(): void
    {
        for ($attempt = 0; $attempt < 20; $attempt++) {
            $this->actingAs($this->manager)->postJson($this->url, ['email' => "nobody{$attempt}@example.test", 'role' => 'kitchen'])->assertUnprocessable();
        }
        $this->actingAs($this->manager)->postJson($this->url, ['email' => 'nobody@example.test', 'role' => 'kitchen'])->assertTooManyRequests();
    }
}
