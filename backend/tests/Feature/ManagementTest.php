<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Branch;
use App\Models\BusinessCategory;
use App\Models\Restaurant;
use App\Models\StaffMembership;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class ManagementTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): User
    {
        $user = User::factory()->create();
        $user->forceFill(['is_platform_admin' => true])->save();

        return $user;
    }

    private function manager(Branch $branch, bool $active = true): User
    {
        $user = User::factory()->create();
        StaffMembership::factory()->create(['user_id' => $user->id, 'branch_id' => $branch->id, 'role' => 'manager', 'is_active' => $active]);

        return $user;
    }

    private function restaurantData(BusinessCategory $category, string $slug = 'test-restaurant'): array
    {
        return ['business_category_id' => $category->id, 'name' => 'Test Restaurant', 'slug' => $slug];
    }

    private function branchData(string $slug = 'central'): array
    {
        return ['name' => 'Central', 'slug' => $slug, 'address_line_1' => 'Main Street 1', 'city' => 'Lipjan'];
    }

    public function test_admin_creates_filters_and_updates_restaurant_with_real_category(): void
    {
        $admin = $this->admin();
        $category = BusinessCategory::factory()->create();
        $url = '/api/admin/restaurants';
        $this->postJson($url, $this->restaurantData($category))->assertUnauthorized();
        $this->actingAs($admin)->getJson('/api/admin/business-categories')->assertJsonPath('data.0.id', $category->id);
        $this->actingAs($admin)->postJson($url, $this->restaurantData($category))->assertCreated()->assertJsonPath('data.status', 'pending');
        $restaurant = Restaurant::firstOrFail();
        $this->actingAs($admin)->getJson($url.'?status=pending&search=Test')->assertOk()->assertJsonPath('meta.total', 1);
        $this->actingAs($admin)->getJson($url.'?status=approved')->assertOk()->assertJsonPath('meta.total', 0);
        $this->actingAs($admin)->patchJson("$url/{$restaurant->id}", ['name' => 'Updated Restaurant'])->assertOk();
        $this->assertSame('Updated Restaurant', $restaurant->fresh()->name);
        $this->assertDatabaseHas('audit_logs', ['action' => 'restaurant_created', 'actor_user_id' => $admin->id]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'restaurant_updated', 'subject_id' => $restaurant->id]);
    }

    public function test_restaurant_validation_and_denied_changes_do_not_mutate_or_audit(): void
    {
        $category = BusinessCategory::factory()->create();
        $inactive = BusinessCategory::factory()->create(['is_active' => false]);
        $restaurant = Restaurant::factory()->create(['business_category_id' => $category->id, 'slug' => 'existing']);
        $admin = $this->admin();
        $customer = User::factory()->create();
        $this->actingAs($admin)->postJson('/api/admin/restaurants', $this->restaurantData($category, 'existing'))->assertUnprocessable();
        $this->actingAs($admin)->postJson('/api/admin/restaurants', $this->restaurantData($inactive))->assertUnprocessable();
        $this->actingAs($admin)->postJson('/api/admin/restaurants', $this->restaurantData($category, 'new') + ['status' => 'approved'])->assertUnprocessable();
        $this->actingAs($customer)->patchJson("/api/admin/restaurants/{$restaurant->id}", ['name' => 'Hijacked'])->assertNotFound();
        $this->actingAs($customer)->postJson("/api/admin/restaurants/{$restaurant->id}/approve")->assertNotFound();
        $this->assertSame('existing', $restaurant->fresh()->slug);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_restaurant_lifecycle_preserves_approval_history_and_reasoned_audit(): void
    {
        $restaurant = Restaurant::factory()->create();
        $admin = $this->admin();
        $base = "/api/admin/restaurants/{$restaurant->id}";
        $this->actingAs($admin)->postJson("$base/suspend", ['reason' => 'Too early'])->assertStatus(409);
        $this->actingAs($admin)->postJson("$base/approve")->assertOk()->assertJsonPath('data.status', 'approved');
        $approvedAt = $restaurant->fresh()->approved_at;
        $this->actingAs($admin)->postJson("$base/approve")->assertStatus(409);
        $this->actingAs($admin)->postJson("$base/suspend", ['reason' => 'x'])->assertUnprocessable();
        $this->actingAs($admin)->postJson("$base/suspend", ['reason' => 'Safety closure'])->assertOk();
        $this->actingAs($admin)->postJson("$base/reactivate")->assertOk()->assertJsonPath('data.status', 'approved');
        $this->assertSame($admin->id, $restaurant->fresh()->approved_by);
        $this->assertTrue($approvedAt->equalTo($restaurant->fresh()->approved_at));
        $this->assertSame(['restaurant_approved', 'restaurant_suspended', 'restaurant_reactivated'], AuditLog::pluck('action')->all());
        $this->assertSame('Safety closure', AuditLog::where('action', 'restaurant_suspended')->firstOrFail()->after_state['reason']);
        $rejected = Restaurant::factory()->create();
        $this->actingAs($admin)->postJson("/api/admin/restaurants/{$rejected->id}/reject", ['reason' => 'Incomplete profile'])->assertOk();
        $this->assertNull($rejected->fresh()->approved_at);
        $this->actingAs($admin)->postJson("/api/admin/restaurants/{$rejected->id}/approve")->assertStatus(409);
    }

    public function test_admin_creates_branch_and_slugs_are_scoped_per_restaurant(): void
    {
        $admin = $this->admin();
        $a = Restaurant::factory()->create();
        $b = Restaurant::factory()->create();
        $this->actingAs($admin)->postJson("/api/admin/restaurants/{$a->id}/branches", $this->branchData())->assertCreated()->assertJsonPath('data.timezone', 'Europe/Belgrade');
        $this->actingAs($admin)->postJson("/api/admin/restaurants/{$a->id}/branches", $this->branchData())->assertUnprocessable();
        $this->actingAs($admin)->postJson("/api/admin/restaurants/{$b->id}/branches", $this->branchData())->assertCreated();
        $this->actingAs($admin)->getJson('/api/admin/branches?status=active')->assertJsonPath('meta.total', 2);
        $this->assertDatabaseCount('branches', 2);
        $this->assertSame(2, AuditLog::where('action', 'branch_created')->count());
    }

    public function test_manager_is_scoped_and_other_roles_cannot_manage_branches(): void
    {
        $a = Branch::factory()->create();
        $b = Branch::factory()->create();
        $manager = $this->manager($a);
        $customer = User::factory()->create();
        $kitchen = User::factory()->create();
        $pickup = User::factory()->create();
        StaffMembership::factory()->create(['user_id' => $kitchen->id, 'branch_id' => $a->id, 'role' => 'kitchen']);
        StaffMembership::factory()->create(['user_id' => $pickup->id, 'branch_id' => $a->id, 'role' => 'pickup']);
        $this->actingAs($manager)->patchJson("/api/manage/branches/{$a->id}", ['city' => 'Prishtina'])->assertOk();
        $this->actingAs($manager)->patchJson("/api/manage/branches/{$b->id}", ['city' => 'Hijack'])->assertNotFound();
        $this->actingAs($manager)->postJson("/api/admin/branches/{$a->id}/suspend", ['reason' => 'Unauthorized change'])->assertNotFound();
        $this->actingAs($manager)->postJson("/api/admin/restaurants/{$b->restaurant_id}/branches", $this->branchData())->assertForbidden();
        $this->actingAs($manager)->postJson("/api/admin/restaurants/{$a->restaurant_id}/approve")->assertNotFound();
        foreach ([$customer, $kitchen, $pickup] as $user) {
            $this->actingAs($user)->patchJson("/api/manage/branches/{$a->id}", ['city' => 'Hijack'])->assertNotFound();
            $this->actingAs($user)->putJson("/api/manage/branches/{$a->id}/pickup-settings", $this->settings())->assertNotFound();
        }
        $this->assertSame('Prishtina', $a->fresh()->city);
        $this->assertSame('Lipjan', $b->fresh()->city);
        $this->assertSame(1, AuditLog::count());
    }

    private function settings(): array
    {
        return ['pickup_enabled' => true, 'max_pickup_orders_per_slot' => 8, 'slot_interval_minutes' => 15, 'advance_booking_days' => 7, 'default_prep_minutes' => 20];
    }

    public function test_inactive_manager_and_invalid_branch_data_are_rejected_without_audit(): void
    {
        $branch = Branch::factory()->create();
        $inactive = $this->manager($branch, false);
        $admin = $this->admin();
        $this->actingAs($inactive)->patchJson("/api/manage/branches/{$branch->id}", ['city' => 'Changed'])->assertNotFound();
        $this->actingAs($admin)->patchJson("/api/manage/branches/{$branch->id}", ['latitude' => 91, 'longitude' => 20])->assertUnprocessable();
        $this->actingAs($admin)->patchJson("/api/manage/branches/{$branch->id}", ['latitude' => 40])->assertUnprocessable();
        $this->actingAs($admin)->patchJson("/api/manage/branches/{$branch->id}", ['default_prep_minutes' => 0])->assertUnprocessable();
        $this->assertSame('Lipjan', $branch->fresh()->city);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_opening_hours_validate_overlaps_overnight_and_access(): void
    {
        $branch = Branch::factory()->create();
        $other = Branch::factory()->create();
        $manager = $this->manager($branch);
        $url = "/api/manage/branches/{$branch->id}/opening-hours";
        $intervals = [
            ['weekday' => 1, 'opens_at' => '09:00', 'closes_at' => '12:00', 'closes_next_day' => false],
            ['weekday' => 1, 'opens_at' => '17:00', 'closes_at' => '01:00', 'closes_next_day' => true],
        ];
        $this->actingAs($manager)->putJson($url, ['intervals' => $intervals])->assertOk()->assertJsonCount(2, 'data');
        $this->actingAs($manager)->getJson($url)->assertOk()->assertJsonCount(2, 'data');
        $this->actingAs($manager)->putJson($url, ['intervals' => [
            $intervals[0], ['weekday' => 1, 'opens_at' => '11:00', 'closes_at' => '13:00', 'closes_next_day' => false],
        ]])->assertUnprocessable();
        $this->actingAs($manager)->putJson($url, ['intervals' => [
            ['weekday' => 2, 'opens_at' => '12:00', 'closes_at' => '12:00', 'closes_next_day' => false],
        ]])->assertUnprocessable();
        $this->actingAs($manager)->putJson($url, ['intervals' => [
            ['weekday' => 7, 'opens_at' => '23:00', 'closes_at' => '02:00', 'closes_next_day' => true],
            ['weekday' => 1, 'opens_at' => '01:00', 'closes_at' => '03:00', 'closes_next_day' => false],
        ]])->assertUnprocessable();
        $this->actingAs($manager)->putJson("/api/manage/branches/{$other->id}/opening-hours", ['intervals' => []])->assertNotFound();
        $this->actingAs($manager)->putJson($url, ['intervals' => []])->assertOk()->assertJsonCount(0, 'data');
        $this->assertSame(2, AuditLog::where('action', 'opening_hours_updated')->count());
    }

    public function test_pickup_settings_validation_access_and_eligibility_gates(): void
    {
        $restaurant = Restaurant::factory()->create();
        $branch = Branch::factory()->create(['restaurant_id' => $restaurant->id]);
        $manager = $this->manager($branch);
        $admin = $this->admin();
        $url = "/api/manage/branches/{$branch->id}/pickup-settings";
        $this->actingAs($manager)->putJson($url, array_merge($this->settings(), ['max_pickup_orders_per_slot' => 0]))->assertUnprocessable();
        $this->actingAs($manager)->putJson($url, array_merge($this->settings(), ['slot_interval_minutes' => 7]))->assertUnprocessable();
        $this->assertDatabaseCount('audit_logs', 0);
        $this->actingAs($manager)->putJson($url, array_merge($this->settings(), ['max_pickup_orders_per_slot' => 12]))->assertOk()->assertJsonPath('data.max_pickup_orders_per_slot', 12);
        $this->assertFalse($branch->fresh()->acceptsNewPickupOrders());
        $this->actingAs($admin)->postJson("/api/admin/restaurants/{$restaurant->id}/approve")->assertOk();
        $this->assertTrue($branch->fresh()->acceptsNewPickupOrders());
        $this->actingAs($manager)->putJson($url, array_merge($this->settings(), ['pickup_enabled' => false]))->assertOk();
        $this->assertFalse($branch->fresh()->acceptsNewPickupOrders());
        $this->actingAs($manager)->putJson($url, $this->settings())->assertOk();
        $this->assertTrue($branch->fresh()->acceptsNewPickupOrders());
        $this->actingAs($admin)->postJson("/api/admin/branches/{$branch->id}/suspend", ['reason' => 'Temporarily closed'])->assertOk();
        $this->assertFalse($branch->fresh()->acceptsNewPickupOrders());
        $this->actingAs($admin)->postJson("/api/admin/branches/{$branch->id}/reactivate")->assertOk();
        $this->actingAs($admin)->postJson("/api/admin/restaurants/{$restaurant->id}/suspend", ['reason' => 'Temporarily closed'])->assertOk();
        $this->assertFalse($branch->fresh()->acceptsNewPickupOrders());
        $this->assertSame('pickup_settings_updated', AuditLog::firstOrFail()->action);
        $this->assertDatabaseHas('audit_logs', ['action' => 'branch_suspended', 'branch_id' => $branch->id]);
    }
}
