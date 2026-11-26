<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\MenuCategory;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\OrderStatusHistory;
use App\Models\Payment;
use App\Models\Product;
use App\Models\Restaurant;
use App\Models\StaffMembership;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class BranchReportsTest extends TestCase
{
    use RefreshDatabase;

    private Branch $branch;

    private Branch $otherBranch;

    private Product $product;

    private User $manager;

    private User $kitchen;

    private User $pickup;

    private User $otherManager;

    private User $customer;

    private User $admin;

    protected function setUp(): void
    {
        parent::setUp();

        // This runtime lacks the Europe/Pristina alias; Europe/Belgrade has the same DST rules.
        Carbon::setTestNow(Carbon::parse('2026-11-19 10:00:00', 'Europe/Belgrade'));

        $restaurant = Restaurant::factory()->create([
            'status' => Restaurant::STATUS_APPROVED,
            'approved_at' => now(),
        ]);
        $this->branch = Branch::factory()->create([
            'restaurant_id' => $restaurant->id,
            'timezone' => 'Europe/Belgrade',
            'name' => 'Qendra',
        ]);
        $this->otherBranch = Branch::factory()->create([
            'restaurant_id' => $restaurant->id,
            'timezone' => 'Europe/Belgrade',
            'name' => 'Fusha',
        ]);

        $category = MenuCategory::factory()->create(['branch_id' => $this->branch->id]);
        $this->product = Product::factory()->create([
            'branch_id' => $this->branch->id,
            'menu_category_id' => $category->id,
            'name' => 'Grilled plate',
            'price_cents' => 800,
        ]);

        $this->manager = $this->staffMember($this->branch, StaffMembership::ROLE_MANAGER);
        $this->kitchen = $this->staffMember($this->branch, StaffMembership::ROLE_KITCHEN);
        $this->pickup = $this->staffMember($this->branch, StaffMembership::ROLE_PICKUP);
        $this->otherManager = $this->staffMember($this->otherBranch, StaffMembership::ROLE_MANAGER);
        $this->customer = User::factory()->create();
        $this->admin = User::factory()->create();
        $this->admin->forceFill(['is_platform_admin' => true])->save();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function staffMember(Branch $branch, string $role): User
    {
        $user = User::factory()->create();
        StaffMembership::factory()->create([
            'user_id' => $user->id,
            'branch_id' => $branch->id,
            'role' => $role,
        ]);

        return $user;
    }

    private function order(string $createdAtUtc, string $status = Order::STATUS_COMPLETED, ?Branch $branch = null): Order
    {
        $order = Order::create([
            'branch_id' => ($branch ?? $this->branch)->id,
            'customer_id' => $this->customer->id,
            'pickup_mode' => 'asap',
            'status' => $status,
            'status_version' => 1,
            'total_cents' => 1000,
        ]);
        $order->forceFill(['created_at' => Carbon::parse($createdAtUtc, 'UTC')])->saveQuietly();

        return $order;
    }

    private function item(Order $order, string $name, int $quantity, ?Product $product = null): OrderItem
    {
        return OrderItem::create([
            'order_id' => $order->id,
            'product_id' => ($product ?? $this->product)->id,
            'product_name_snapshot' => $name,
            'quantity' => $quantity,
            'unit_price_cents' => 500,
            'line_total_cents' => $quantity * 500,
            'preparation_status' => OrderItem::PREPARATION_COMPLETED,
        ]);
    }

    private function payment(Order $order, string $status, int $amountCents, ?string $paidAtUtc = null): Payment
    {
        return Payment::create([
            'order_id' => $order->id,
            'status' => $status,
            'amount_cents' => $amountCents,
            'paid_at_utc' => $paidAtUtc === null ? null : Carbon::parse($paidAtUtc, 'UTC'),
        ]);
    }

    private function ready(Order $order, string $preparationStartedUtc, string $readyAtUtc, ?string $estimatedReadyUtc = null, ?int $version = null): void
    {
        $order->forceFill([
            'preparation_started_at_utc' => Carbon::parse($preparationStartedUtc, 'UTC'),
            'estimated_ready_at_utc' => $estimatedReadyUtc === null ? null : Carbon::parse($estimatedReadyUtc, 'UTC'),
        ])->saveQuietly();

        OrderStatusHistory::create([
            'order_id' => $order->id,
            'changed_by' => $this->kitchen->id,
            'version' => $version ?? ($order->statusHistory()->max('version') + 1),
            'from_status' => Order::STATUS_PREPARING,
            'to_status' => Order::STATUS_READY,
            'changed_at_utc' => Carbon::parse($readyAtUtc, 'UTC'),
        ]);
    }

    private function report(User $actor, array $query = [])
    {
        return $this->actingAs($actor)->getJson(
            "/api/manage/branches/{$this->branch->id}/reports?".http_build_query($query)
        );
    }

    public function test_manager_and_platform_admin_can_read_branch_reports_with_default_range(): void
    {
        $this->order('2026-11-19T09:00:00Z');

        $this->report($this->manager)
            ->assertOk()
            ->assertJsonPath('data.branch.id', $this->branch->id)
            ->assertJsonPath('data.branch.name', 'Qendra')
            ->assertJsonPath('data.branch.timezone', 'Europe/Belgrade')
            ->assertJsonPath('data.range.timezone', 'Europe/Belgrade')
            ->assertJsonPath('data.range.from', '2026-11-13')
            ->assertJsonPath('data.range.to', '2026-11-19')
            ->assertJsonPath('data.summary.orders', 1)
            ->assertJsonPath('data.summary.collected_revenue_cents', 0)
            ->assertJsonPath('data.summary.average_preparation_seconds', null)
            ->assertJsonPath('data.summary.late_ready_orders', 0)
            ->assertJsonPath('data.summary.cancelled_orders', 0)
            ->assertJsonPath('data.summary.rejected_orders', 0)
            ->assertJsonPath('data.top_products', []);

        $this->report($this->admin)->assertOk()->assertJsonPath('data.summary.orders', 1);
    }

    public function test_non_manager_roles_and_foreign_branch_staff_cannot_read_reports(): void
    {
        $this->getJson("/api/manage/branches/{$this->branch->id}/reports")->assertUnauthorized();

        foreach ([$this->kitchen, $this->pickup, $this->customer, $this->otherManager] as $denied) {
            $this->report($denied)->assertNotFound();
        }

        $this->report($this->manager)->assertOk();
    }

    public function test_orders_and_payments_are_scoped_by_branch_and_branch_timezone_boundaries(): void
    {
        $this->order('2026-11-18T23:30:00Z'); // 2026-11-19 00:30 in the branch timezone.
        $this->order('2026-11-19T22:59:00Z'); // 2026-11-19 23:59 in the branch timezone.
        $this->order('2026-11-19T23:00:00Z'); // 2026-11-20 00:00: next day, excluded.
        $this->order('2026-11-18T22:59:00Z'); // 2026-11-18 23:59: previous day, excluded.
        $this->order('2026-11-19T12:00:00Z', Order::STATUS_COMPLETED, $this->otherBranch);

        $paidInside = $this->order('2026-11-19T12:00:00Z');
        $this->payment($paidInside, Payment::STATUS_PAID, 1000, '2026-11-19T22:00:00Z');
        $paidAfterBoundary = $this->order('2026-11-19T13:00:00Z');
        $this->payment($paidAfterBoundary, Payment::STATUS_PAID, 700, '2026-11-19T23:30:00Z');

        $this->report($this->manager, ['from' => '2026-11-19', 'to' => '2026-11-19'])
            ->assertOk()
            ->assertJsonPath('data.summary.orders', 4)
            ->assertJsonPath('data.summary.collected_revenue_cents', 1000);
    }

    public function test_collected_revenue_uses_paid_payment_amounts_and_excludes_unpaid_or_closed_orders(): void
    {
        $completed = $this->order('2026-11-19T09:00:00Z');
        $completed->forceFill(['total_cents' => 3000])->saveQuietly();
        $this->payment($completed, Payment::STATUS_PAID, 1800, '2026-11-19T10:00:00Z');

        $unpaid = $this->order('2026-11-19T09:05:00Z');
        $unpaid->forceFill(['total_cents' => 900])->saveQuietly();
        $this->payment($unpaid, Payment::STATUS_UNPAID, 900);

        $cancelled = $this->order('2026-11-19T09:10:00Z', Order::STATUS_CANCELLED);
        $this->payment($cancelled, Payment::STATUS_PAID, 500, '2026-11-19T10:10:00Z');

        $rejected = $this->order('2026-11-19T09:15:00Z', Order::STATUS_REJECTED);
        $this->payment($rejected, Payment::STATUS_PAID, 300, '2026-11-19T10:15:00Z');

        $settledLater = $this->order('2026-11-19T09:20:00Z');
        $this->payment($settledLater, Payment::STATUS_PAID, 700, '2026-11-20T09:00:00Z');

        $foreign = $this->order('2026-11-19T09:25:00Z', Order::STATUS_COMPLETED, $this->otherBranch);
        $this->payment($foreign, Payment::STATUS_PAID, 5000, '2026-11-19T10:25:00Z');

        $this->report($this->manager, ['from' => '2026-11-19', 'to' => '2026-11-19'])
            ->assertOk()
            ->assertJsonPath('data.summary.collected_revenue_cents', 1800);
    }

    public function test_cancelled_and_rejected_orders_are_counted_separately_and_excluded_from_sales(): void
    {
        $completed = $this->order('2026-11-19T09:00:00Z');
        $this->item($completed, 'Grilled plate', 2);

        $cancelled = $this->order('2026-11-19T09:10:00Z', Order::STATUS_CANCELLED);
        $this->item($cancelled, 'Cancelled dish', 9);
        $this->payment($cancelled, Payment::STATUS_PAID, 900, '2026-11-19T10:10:00Z');

        $rejected = $this->order('2026-11-19T09:20:00Z', Order::STATUS_REJECTED);
        $this->item($rejected, 'Rejected dish', 7);
        $this->payment($rejected, Payment::STATUS_PAID, 700, '2026-11-19T10:20:00Z');

        $response = $this->report($this->manager, ['from' => '2026-11-19', 'to' => '2026-11-19'])
            ->assertOk()
            ->assertJsonPath('data.summary.orders', 3)
            ->assertJsonPath('data.summary.cancelled_orders', 1)
            ->assertJsonPath('data.summary.rejected_orders', 1)
            ->assertJsonPath('data.summary.collected_revenue_cents', 0)
            ->assertJsonCount(1, 'data.top_products')
            ->assertJsonPath('data.top_products.0.product_name', 'Grilled plate')
            ->assertJsonPath('data.top_products.0.quantity', 2);

        $this->assertNotContains('Cancelled dish', array_column($response->json('data.top_products'), 'product_name'));
        $this->assertNotContains('Rejected dish', array_column($response->json('data.top_products'), 'product_name'));
    }

    public function test_top_products_use_historical_name_snapshots_and_rank_the_top_five(): void
    {
        foreach ([['Zeta soup', 6], ['Beta plate', 5], ['Gamma salad', 4], ['Alpha pie', 3], ['Delta stew', 2], ['Epsilon tea', 1]] as [$name, $quantity]) {
            $this->item($this->order('2026-11-19T09:00:00Z'), $name, $quantity);
        }

        $historical = $this->order('2026-11-19T09:30:00Z');
        $this->item($historical, 'Historical soup', 8);
        $this->product->forceFill(['name' => 'Renamed today'])->saveQuietly();

        $foreign = $this->order('2026-11-19T09:45:00Z', Order::STATUS_COMPLETED, $this->otherBranch);
        $this->item($foreign, 'Foreign dish', 99);

        $response = $this->report($this->manager, ['from' => '2026-11-19', 'to' => '2026-11-19'])
            ->assertOk()
            ->assertJsonCount(5, 'data.top_products')
            ->assertJsonPath('data.top_products.0.product_name', 'Historical soup')
            ->assertJsonPath('data.top_products.0.quantity', 8)
            ->assertJsonPath('data.top_products.1.product_name', 'Zeta soup')
            ->assertJsonPath('data.top_products.4.product_name', 'Alpha pie');

        $this->assertSame([8, 6, 5, 4, 3], array_column($response->json('data.top_products'), 'quantity'));
        $this->assertNotContains('Renamed today', array_column($response->json('data.top_products'), 'product_name'));
        $this->assertNotContains('Foreign dish', array_column($response->json('data.top_products'), 'product_name'));
    }

    public function test_preparation_average_uses_first_ready_transition_and_late_orders_count_once(): void
    {
        $onTime = $this->order('2026-11-19T08:30:00Z');
        $this->ready($onTime, '2026-11-19T09:00:00Z', '2026-11-19T09:20:00Z', '2026-11-19T09:30:00Z');

        $late = $this->order('2026-11-19T08:40:00Z');
        $this->ready($late, '2026-11-19T09:10:00Z', '2026-11-19T09:20:00Z', '2026-11-19T09:15:00Z');
        // Duplicate ready rows must not double-count the order or distort the first ready timestamp.
        $this->ready($late, '2026-11-19T09:10:00Z', '2026-11-19T09:35:00Z', '2026-11-19T09:15:00Z');

        $this->report($this->manager, ['from' => '2026-11-19', 'to' => '2026-11-19'])
            ->assertOk()
            ->assertJsonPath('data.summary.average_preparation_seconds', 900)
            ->assertJsonPath('data.summary.late_ready_orders', 1);
    }

    public function test_invalid_and_reversed_date_ranges_are_rejected(): void
    {
        $this->report($this->manager, ['from' => '2026-11-20', 'to' => '2026-11-19'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('to');

        $this->report($this->manager, ['from' => '19-11-2026', 'to' => '2026-11-19'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('from');

        $this->report($this->manager, ['from' => '2026-02-30', 'to' => '2026-03-05'])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('from');
    }

    public function test_empty_period_returns_zero_and_empty_results(): void
    {
        $this->order('2026-11-19T09:00:00Z');

        $this->report($this->manager, ['from' => '2026-12-01', 'to' => '2026-12-07'])
            ->assertOk()
            ->assertJsonPath('data.summary.orders', 0)
            ->assertJsonPath('data.summary.collected_revenue_cents', 0)
            ->assertJsonPath('data.summary.average_preparation_seconds', null)
            ->assertJsonPath('data.summary.late_ready_orders', 0)
            ->assertJsonPath('data.summary.cancelled_orders', 0)
            ->assertJsonPath('data.summary.rejected_orders', 0)
            ->assertJsonPath('data.top_products', []);
    }
}
