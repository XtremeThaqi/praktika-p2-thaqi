<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\BusinessCategory;
use App\Models\Order;
use App\Models\Restaurant;
use App\Models\StaffMembership;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class AdminOverviewTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): User
    {
        $user = User::factory()->create();
        $user->forceFill(['is_platform_admin' => true])->save();

        return $user;
    }

    private function order(Branch $branch, User $customer, string $status, ?string $createdAt = null): Order
    {
        $order = Order::create(['branch_id' => $branch->id, 'customer_id' => $customer->id, 'pickup_mode' => 'asap', 'status' => $status, 'status_version' => 1, 'total_cents' => 1000]);
        if ($createdAt) {
            $order->forceFill(['created_at' => $createdAt])->saveQuietly();
        }

        return $order;
    }

    public function test_an_administrator_sees_counts_for_every_part_of_the_platform(): void
    {
        $admin = $this->admin();
        $category = BusinessCategory::factory()->create(['is_active' => true]);
        BusinessCategory::factory()->create(['is_active' => false]);
        $approved = Restaurant::factory()->create(['business_category_id' => $category->id, 'status' => Restaurant::STATUS_APPROVED, 'approved_at' => now()]);
        Restaurant::factory()->count(2)->create(['business_category_id' => $category->id, 'status' => Restaurant::STATUS_PENDING]);
        Restaurant::factory()->create(['business_category_id' => $category->id, 'status' => Restaurant::STATUS_SUSPENDED]);
        $branch = Branch::factory()->create(['restaurant_id' => $approved->id, 'status' => Branch::STATUS_ACTIVE]);
        Branch::factory()->create(['restaurant_id' => $approved->id, 'status' => Branch::STATUS_SUSPENDED]);

        $manager = User::factory()->create();
        StaffMembership::factory()->create(['user_id' => $manager->id, 'branch_id' => $branch->id, 'role' => StaffMembership::ROLE_MANAGER, 'is_active' => true]);
        $cook = User::factory()->create();
        StaffMembership::factory()->create(['user_id' => $cook->id, 'branch_id' => $branch->id, 'role' => StaffMembership::ROLE_KITCHEN, 'is_active' => true]);
        $former = User::factory()->create();
        StaffMembership::factory()->create(['user_id' => $former->id, 'branch_id' => $branch->id, 'role' => StaffMembership::ROLE_PICKUP, 'is_active' => false]);
        $customer = User::factory()->create();
        $customer->forceFill(['suspended_at' => now()])->save();

        $this->order($branch, $customer, Order::STATUS_PENDING);
        $this->order($branch, $customer, Order::STATUS_PREPARING);
        $this->order($branch, $customer, Order::STATUS_READY);
        $this->order($branch, $customer, Order::STATUS_COMPLETED);
        $this->order($branch, $customer, Order::STATUS_COMPLETED, now()->subDays(2)->toDateTimeString());

        $data = $this->actingAs($admin)->getJson('/api/admin/overview')->assertOk()->json('data');

        $restaurants = Restaurant::count();
        $this->assertSame($restaurants, $data['restaurants']['total']);
        $this->assertSame([2, 1, 0], [$data['restaurants']['pending'], $data['restaurants']['suspended'], $data['restaurants']['rejected']]);
        $this->assertSame(['active' => 1, 'suspended' => 1, 'total' => 2], $data['branches']);
        $this->assertSame(BusinessCategory::where('is_active', true)->count(), $data['categories']['active']);
        $this->assertSame(1, $data['categories']['inactive']);
        $this->assertSame(['total' => 5, 'administrators' => 1, 'staff' => 2, 'customers' => 2, 'managers' => 1, 'suspended' => 1], $data['users']);
        $this->assertSame(['live' => 3, 'waiting' => 1, 'last_24_hours' => 4], $data['orders']);
    }

    public function test_the_overview_has_counts_only_and_reads_nothing_private(): void
    {
        $admin = $this->admin();
        $customer = User::factory()->create(['email' => 'private@example.test', 'name' => 'Private Person']);
        $restaurant = Restaurant::factory()->create(['name' => 'Secret Kitchen', 'status' => Restaurant::STATUS_PENDING]);

        DB::enableQueryLog();
        $response = $this->actingAs($admin)->getJson('/api/admin/overview')->assertOk();
        $queries = count(DB::getQueryLog());
        DB::disableQueryLog();

        $json = $response->getContent();
        foreach (['private@example.test', 'Private Person', 'Secret Kitchen', 'password'] as $private) {
            $this->assertStringNotContainsString($private, $json);
        }
        $data = $response->json('data');
        array_walk_recursive($data, function ($value, $key) {
            $this->assertTrue(is_int($value) || $key === 'server_time_utc', "{$key} is a count");
        });
        $this->assertLessThanOrEqual(20, $queries);
        $this->assertDatabaseCount('audit_logs', 0);
        $this->assertSame(Restaurant::STATUS_PENDING, $restaurant->fresh()->status);
        $this->assertNotNull($customer->fresh());
    }

    public function test_only_administrators_can_see_it(): void
    {
        $branch = Branch::factory()->create();
        $manager = User::factory()->create();
        StaffMembership::factory()->create(['user_id' => $manager->id, 'branch_id' => $branch->id, 'role' => StaffMembership::ROLE_MANAGER, 'is_active' => true]);

        $this->actingAs($manager)->getJson('/api/admin/overview')->assertForbidden();
        $this->actingAs(User::factory()->create())->getJson('/api/admin/overview')->assertForbidden();
        auth()->forgetGuards();
        $this->getJson('/api/admin/overview')->assertUnauthorized();
    }
}
