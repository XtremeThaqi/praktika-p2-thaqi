<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\MenuCategory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderStatusHistory;
use App\Models\Product;
use App\Models\Restaurant;
use App\Models\StaffMembership;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

class BranchOverviewTest extends TestCase
{
    use RefreshDatabase;

    private Branch $branch;

    private Branch $otherBranch;

    private Product $product;

    private User $customer;

    protected function setUp(): void
    {
        parent::setUp();
        // 10:00 local (Europe/Belgrade has the same rules as Europe/Pristina) = 09:00 UTC.
        Carbon::setTestNow(Carbon::parse('2026-11-19 10:00:00', 'Europe/Belgrade'));

        $restaurant = Restaurant::factory()->create(['status' => Restaurant::STATUS_APPROVED, 'approved_at' => now(), 'name' => 'Demo Grill']);
        $this->branch = Branch::factory()->create(['restaurant_id' => $restaurant->id, 'timezone' => 'Europe/Belgrade', 'name' => 'Qendra']);
        $this->otherBranch = Branch::factory()->create(['restaurant_id' => $restaurant->id, 'timezone' => 'Europe/Belgrade', 'name' => 'Fusha']);
        $category = MenuCategory::factory()->create(['branch_id' => $this->branch->id]);
        $this->product = Product::factory()->create(['branch_id' => $this->branch->id, 'menu_category_id' => $category->id]);
        $this->customer = User::factory()->create(['name' => 'Arta Krasniqi']);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function staff(Branch $branch, string $role, bool $active = true): User
    {
        $user = User::factory()->create();
        StaffMembership::factory()->create(['user_id' => $user->id, 'branch_id' => $branch->id, 'role' => $role, 'is_active' => $active]);

        return $user;
    }

    private function order(string $status, array $attributes = [], ?Branch $branch = null, int $quantity = 1): Order
    {
        $order = Order::create([
            'branch_id' => ($branch ?? $this->branch)->id,
            'customer_id' => $this->customer->id,
            'pickup_mode' => 'asap',
            'status' => $status,
            'status_version' => 1,
            'total_cents' => 1000,
        ]);
        $order->forceFill($attributes)->saveQuietly();
        OrderItem::create([
            'order_id' => $order->id,
            'product_id' => $this->product->id,
            'product_name_snapshot' => 'Plate',
            'quantity' => $quantity,
            'unit_price_cents' => 500,
            'line_total_cents' => $quantity * 500,
        ]);

        return $order;
    }

    public function test_the_overview_counts_live_orders_lateness_and_todays_completions(): void
    {
        $utc = fn (string $local) => Carbon::parse($local, 'Europe/Belgrade')->utc();
        $this->order(Order::STATUS_PENDING);
        $this->order(Order::STATUS_PENDING);
        $this->order(Order::STATUS_ACCEPTED, ['estimated_ready_at_utc' => $utc('2026-11-19 10:20')]);
        $this->order(Order::STATUS_PREPARING, ['estimated_ready_at_utc' => $utc('2026-11-19 09:50')]); // late
        $this->order(Order::STATUS_ACCEPTED, ['estimated_ready_at_utc' => $utc('2026-11-19 09:40')]); // late
        $this->order(Order::STATUS_READY, ['estimated_ready_at_utc' => $utc('2026-11-19 09:30')]); // ready, not late
        $this->order(Order::STATUS_COMPLETED, ['completed_at_utc' => $utc('2026-11-19 00:30')]); // today, local
        $this->order(Order::STATUS_COMPLETED, ['completed_at_utc' => $utc('2026-11-18 23:30')]); // yesterday, local
        $this->order(Order::STATUS_REJECTED);
        $this->order(Order::STATUS_PENDING, [], $this->otherBranch);
        $this->order(Order::STATUS_PREPARING, ['estimated_ready_at_utc' => $utc('2026-11-19 09:00')], $this->otherBranch);

        $manager = $this->staff($this->branch, StaffMembership::ROLE_MANAGER);
        $data = $this->actingAs($manager)->getJson("/api/manage/branches/{$this->branch->id}/overview")->assertOk()->json('data');

        $this->assertSame(['waiting' => 2, 'accepted' => 2, 'preparing' => 1, 'ready' => 1, 'late' => 2, 'completed_today' => 1], $data['counts']);
        $this->assertSame(['id', 'name', 'restaurant_name', 'status', 'timezone', 'accepts_orders', 'open_now'], array_keys($data['branch']));
        $this->assertSame(['Qendra', 'Demo Grill', true], [$data['branch']['name'], $data['branch']['restaurant_name'], $data['branch']['accepts_orders']]);
        $this->assertSame(['kitchen' => false, 'pickup' => false], $data['access'], 'A manager is not given the kitchen or pickup screens.');
    }

    public function test_next_pickups_are_the_soonest_active_orders_without_private_customer_fields(): void
    {
        $utc = fn (string $local) => Carbon::parse($local, 'Europe/Belgrade')->utc();
        $this->order(Order::STATUS_PENDING, ['requested_pickup_at_utc' => $utc('2026-11-19 10:05')]);
        $third = $this->order(Order::STATUS_ACCEPTED, ['estimated_ready_at_utc' => $utc('2026-11-19 10:30')], quantity: 3);
        $first = $this->order(Order::STATUS_PREPARING, ['estimated_ready_at_utc' => $utc('2026-11-19 09:45')]);
        $second = $this->order(Order::STATUS_READY, ['estimated_ready_at_utc' => $utc('2026-11-19 10:00')]);
        OrderStatusHistory::create(['order_id' => $second->id, 'version' => 2, 'from_status' => Order::STATUS_PREPARING, 'to_status' => Order::STATUS_READY, 'changed_at_utc' => $utc('2026-11-19 09:52')]);
        $this->order(Order::STATUS_COMPLETED, ['estimated_ready_at_utc' => $utc('2026-11-19 09:00')]);
        for ($i = 0; $i < 5; $i++) {
            $this->order(Order::STATUS_ACCEPTED, ['estimated_ready_at_utc' => $utc('2026-11-19 12:00')]);
        }

        $manager = $this->staff($this->branch, StaffMembership::ROLE_MANAGER);
        $next = $this->actingAs($manager)->getJson("/api/manage/branches/{$this->branch->id}/overview")->assertOk()->json('data.next_pickups');

        $this->assertCount(6, $next);
        $this->assertSame([$first->id, $second->id, $third->id], array_slice(array_column($next, 'id'), 0, 3), 'Pending and finished orders are not pickups.');
        $this->assertSame(['id', 'status', 'customer_name', 'pickup_mode', 'requested_pickup_at_utc', 'estimated_ready_at_utc', 'ready_at_utc', 'item_count', 'late'], array_keys($next[0]));
        $this->assertSame([null, $utc('2026-11-19 09:52')->toIso8601String(), null], array_column(array_slice($next, 0, 3), 'ready_at_utc'), 'When it really became ready, not the estimate.');
        $this->assertSame([true, false, false], array_column(array_slice($next, 0, 3), 'late'));
        $this->assertSame(3, $next[2]['item_count']);
        $this->assertSame('Arta Krasniqi', $next[0]['customer_name']);

        $json = $this->actingAs($manager)->getJson("/api/manage/branches/{$this->branch->id}/overview")->getContent();
        $this->assertStringNotContainsString($this->customer->email, $json);
        $this->assertStringNotContainsString('pickup_token', $json);
    }

    public function test_only_this_branchs_managers_and_administrators_see_it(): void
    {
        $url = "/api/manage/branches/{$this->branch->id}/overview";
        foreach ([
            $this->staff($this->otherBranch, StaffMembership::ROLE_MANAGER),
            $this->staff($this->branch, StaffMembership::ROLE_KITCHEN),
            $this->staff($this->branch, StaffMembership::ROLE_PICKUP),
            $this->staff($this->branch, StaffMembership::ROLE_MANAGER, active: false),
            $this->customer,
        ] as $user) {
            $this->actingAs($user)->getJson($url)->assertNotFound();
        }

        $admin = User::factory()->create();
        $admin->forceFill(['is_platform_admin' => true])->save();
        $this->actingAs($admin)->getJson($url)->assertOk()->assertJsonPath('data.access', ['kitchen' => true, 'pickup' => true]);

        auth()->forgetGuards();
        $this->getJson($url)->assertUnauthorized();
    }

    public function test_the_overview_is_read_only_and_uses_a_fixed_number_of_queries(): void
    {
        for ($i = 0; $i < 8; $i++) {
            $this->order(Order::STATUS_PREPARING, ['estimated_ready_at_utc' => now()->addMinutes($i)]);
        }
        $manager = $this->staff($this->branch, StaffMembership::ROLE_MANAGER);
        $before = Order::orderBy('id')->get(['id', 'status', 'status_version', 'updated_at'])->toArray();

        DB::enableQueryLog();
        $this->actingAs($manager)->getJson("/api/manage/branches/{$this->branch->id}/overview")->assertOk();
        $queries = count(DB::getQueryLog());
        DB::disableQueryLog();

        $this->assertLessThanOrEqual(15, $queries);
        $this->assertSame($before, Order::orderBy('id')->get(['id', 'status', 'status_version', 'updated_at'])->toArray());
        $this->assertDatabaseCount('audit_logs', 0);
    }
}
