<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Order;
use App\Models\Restaurant;
use App\Models\StaffMembership;
use App\Models\Station;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class ChannelAuthorizationTest extends TestCase
{
    use RefreshDatabase;

    private Branch $branch;

    private Branch $otherBranch;

    private Station $grill;

    private Station $drinks;

    private User $customer;

    private User $otherCustomer;

    private User $manager;

    private User $otherManager;

    private User $kitchenGrill;

    private User $kitchenDrinks;

    private User $kitchenAll;

    private User $pickup;

    private User $administrator;

    private int $orderId;

    protected function setUp(): void
    {
        parent::setUp();

        $restaurant = Restaurant::factory()->create(['status' => Restaurant::STATUS_APPROVED, 'approved_at' => now()]);
        $this->branch = Branch::factory()->create(['restaurant_id' => $restaurant->id]);
        $this->otherBranch = Branch::factory()->create(['restaurant_id' => $restaurant->id]);
        $this->grill = Station::factory()->create(['branch_id' => $this->branch->id, 'name' => 'Grill']);
        $this->drinks = Station::factory()->create(['branch_id' => $this->branch->id, 'name' => 'Drinks']);
        $foreignStation = Station::factory()->create(['branch_id' => $this->otherBranch->id, 'name' => 'Foreign']);

        $this->customer = User::factory()->create();
        $this->otherCustomer = User::factory()->create();
        $this->manager = $this->staff(StaffMembership::ROLE_MANAGER, $this->branch);
        $this->otherManager = $this->staff(StaffMembership::ROLE_MANAGER, $this->otherBranch);
        $this->kitchenGrill = $this->staff(StaffMembership::ROLE_KITCHEN, $this->branch, $this->grill);
        $this->kitchenDrinks = $this->staff(StaffMembership::ROLE_KITCHEN, $this->branch, $this->drinks);
        $this->kitchenAll = $this->staff(StaffMembership::ROLE_KITCHEN, $this->branch);
        $this->pickup = $this->staff(StaffMembership::ROLE_PICKUP, $this->branch);
        $this->administrator = User::factory()->create(['is_platform_admin' => true]);

        $order = Order::create([
            'branch_id' => $this->branch->id,
            'customer_id' => $this->customer->id,
            'pickup_mode' => 'asap',
            'status' => Order::STATUS_PENDING,
            'status_version' => 1,
            'total_cents' => 1000,
        ]);
        $this->orderId = $order->id;

        $this->foreignStationId = $foreignStation->id;
    }

    private int $foreignStationId;

    private function staff(string $role, Branch $branch, ?Station $station = null): User
    {
        $user = User::factory()->create();
        StaffMembership::factory()->create([
            'user_id' => $user->id,
            'branch_id' => $branch->id,
            'role' => $role,
            'station_id' => $station?->id,
            'is_active' => true,
        ]);

        return $user;
    }

    private function authorize(?User $user, string $channel): TestResponse
    {
        $request = $user ? $this->actingAs($user) : $this;

        return $request->postJson('/api/broadcasting/auth', [
            'socket_id' => '1234.5678',
            'channel_name' => $channel,
        ]);
    }

    public function test_broadcasting_auth_route_is_registered_once_under_the_api_prefix(): void
    {
        $routes = collect(app('router')->getRoutes()->getRoutes())
            ->filter(fn ($route) => $route->uri() === 'api/broadcasting/auth');

        $this->assertCount(1, $routes);
        $route = $routes->first();
        $this->assertContains('api', $route->middleware());
        $this->assertContains('auth:sanctum', $route->middleware());
        $this->assertTrue($route->methods() === ['GET', 'HEAD', 'POST'] || in_array('POST', $route->methods(), true));
    }

    public function test_only_the_owning_customer_can_join_an_order_channel(): void
    {
        $this->authorize($this->customer, "private-orders.{$this->orderId}")->assertOk();
        $this->authorize($this->otherCustomer, "private-orders.{$this->orderId}")->assertForbidden();
    }

    public function test_a_suspended_account_cannot_join_any_private_channel_it_could_join_before(): void
    {
        $joins = [
            [$this->customer, "private-orders.{$this->orderId}"],
            [$this->customer, "private-users.{$this->customer->id}"],
            [$this->manager, "private-branches.{$this->branch->id}.orders"],
            [$this->pickup, "private-branches.{$this->branch->id}.orders"],
            [$this->kitchenAll, "private-branches.{$this->branch->id}.kitchen"],
            [$this->kitchenGrill, "private-stations.{$this->grill->id}"],
        ];
        foreach ($joins as [$user, $channel]) {
            $this->authorize($user, $channel)->assertOk();
        }

        foreach ([$this->customer, $this->manager, $this->pickup, $this->kitchenAll, $this->kitchenGrill] as $user) {
            $user->forceFill(['suspended_at' => now()])->save();
        }
        foreach ($joins as [$user, $channel]) {
            $this->authorize($user->fresh(), $channel)->assertUnauthorized()->assertJsonPath('code', 'account_suspended');
        }

        // Reactivating restores the same channels; nothing else changed.
        $this->kitchenGrill->forceFill(['suspended_at' => null])->save();
        $this->authorize($this->kitchenGrill->fresh(), "private-stations.{$this->grill->id}")->assertOk();
    }

    public function test_a_guest_cannot_join_any_private_channel(): void
    {
        // Nothing in this test signs in, so these requests really are unauthenticated.
        $this->assertGuest();

        $this->authorize(null, "private-orders.{$this->orderId}")->assertUnauthorized();
        $this->authorize(null, "private-branches.{$this->branch->id}.orders")->assertUnauthorized();
        $this->authorize(null, "private-branches.{$this->branch->id}.kitchen")->assertUnauthorized();
        $this->authorize(null, "private-stations.{$this->grill->id}")->assertUnauthorized();
    }

    public function test_branch_managers_and_pickup_staff_can_join_the_branch_orders_channel(): void
    {
        $this->authorize($this->manager, "private-branches.{$this->branch->id}.orders")->assertOk();
        $this->authorize($this->pickup, "private-branches.{$this->branch->id}.orders")->assertOk();
        $this->authorize($this->otherManager, "private-branches.{$this->branch->id}.orders")->assertForbidden();
        $this->authorize($this->customer, "private-branches.{$this->branch->id}.orders")->assertForbidden();
        $this->authorize($this->kitchenAll, "private-branches.{$this->branch->id}.orders")->assertForbidden();
    }

    public function test_platform_administrator_can_join_staff_channels_but_customer_cannot(): void
    {
        $this->authorize($this->administrator, "private-branches.{$this->branch->id}.orders")->assertOk();
        $this->authorize($this->administrator, "private-branches.{$this->branch->id}.kitchen")->assertOk();
        $this->authorize($this->administrator, "private-stations.{$this->grill->id}")->assertOk();

        $this->authorize($this->customer, "private-branches.{$this->branch->id}.orders")->assertForbidden();
        $this->authorize($this->customer, "private-branches.{$this->branch->id}.kitchen")->assertForbidden();
        $this->authorize($this->customer, "private-stations.{$this->grill->id}")->assertForbidden();
    }

    public function test_station_kitchen_access_is_limited_to_its_own_station(): void
    {
        $this->authorize($this->kitchenGrill, "private-stations.{$this->grill->id}")->assertOk();
        $this->authorize($this->kitchenGrill, "private-stations.{$this->drinks->id}")->assertForbidden();
        $this->authorize($this->kitchenGrill, "private-stations.{$this->foreignStationId}")->assertForbidden();
        $this->authorize($this->kitchenGrill, "private-branches.{$this->branch->id}.kitchen")->assertForbidden();
    }

    public function test_all_station_kitchen_access_is_limited_to_the_branch_kitchen_channel(): void
    {
        $this->authorize($this->kitchenAll, "private-branches.{$this->branch->id}.kitchen")->assertOk();
        $this->authorize($this->kitchenAll, "private-stations.{$this->grill->id}")->assertForbidden();
        $this->authorize($this->kitchenAll, "private-branches.{$this->branch->id}.orders")->assertForbidden();
    }

    public function test_inactive_staff_and_customers_cannot_authorize_staff_channels(): void
    {
        $this->kitchenGrill->staffMemberships()->update(['is_active' => false]);

        $this->authorize($this->kitchenGrill, "private-stations.{$this->grill->id}")->assertForbidden();
        $this->authorize($this->customer, "private-stations.{$this->grill->id}")->assertForbidden();
        $this->authorize($this->customer, "private-branches.{$this->branch->id}.kitchen")->assertForbidden();
    }
}
