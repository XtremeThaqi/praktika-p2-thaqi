<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\BusinessCategory;
use App\Models\OptionChoice;
use App\Models\OptionGroup;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\PickupSlot;
use App\Models\PickupToken;
use App\Models\Product;
use App\Models\Restaurant;
use App\Models\StaffMembership;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use RuntimeException;
use Tests\Support\TestDatabaseSafety;
use Tests\TestCase;

class DemoDataSeederTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->app->instance('env', 'local');
    }

    public function test_demo_command_refuses_to_run_outside_the_local_environment(): void
    {
        $this->app->instance('env', 'testing');

        $this->artisan('sofra:demo-seed')
            ->expectsOutput('This command is available only in the local environment.')
            ->assertFailed();

        $this->assertDatabaseCount('business_categories', 0);
        $this->assertDatabaseCount('restaurants', 0);
    }

    public function test_complete_demo_setup_meets_the_pdf_minimums(): void
    {
        $this->artisan('sofra:demo-seed')->assertSuccessful();

        $this->assertDatabaseCount('business_categories', 6);
        $this->assertDatabaseCount('restaurants', 5);
        $this->assertDatabaseCount('branches', 7);
        $this->assertDatabaseCount('users', 5);
        $this->assertDatabaseCount('staff_memberships', 14);
        $this->assertDatabaseCount('opening_hours', 49);

        $this->assertSame(5, Restaurant::distinct('business_category_id')->count('business_category_id'));
        $this->assertSame(5, Restaurant::where('status', Restaurant::STATUS_APPROVED)->count());
        $this->assertSame(2, Restaurant::where('slug', 'demo-pizzeria-ardhi')->firstOrFail()->branches()->count());
        $this->assertSame(6, Branch::where('status', Branch::STATUS_ACTIVE)->count());
        $this->assertTrue(Branch::where('status', Branch::STATUS_ACTIVE)->get()
            ->every(fn (Branch $branch) => $branch->pickup_enabled && $branch->openingHours()->count() === 7));

        $rolesByRestaurant = StaffMembership::with('branch.restaurant')->get()
            ->groupBy(fn (StaffMembership $membership) => $membership->branch->restaurant_id);
        $this->assertGreaterThanOrEqual(2, $rolesByRestaurant->count());
        $this->assertSame(
            [StaffMembership::ROLE_KITCHEN, StaffMembership::ROLE_MANAGER, StaffMembership::ROLE_PICKUP],
            StaffMembership::query()->distinct()->orderBy('role')->pluck('role')->all(),
        );

        $this->assertGreaterThanOrEqual(30, Product::count());
        $this->assertGreaterThanOrEqual(6, OptionGroup::count());
        $this->assertTrue(Product::where('is_available', true)->count() >= 30);
        $this->assertSame(6, Product::where('is_available', false)->count());
        $this->assertTrue(Product::where('is_available', true)->distinct()->count('prep_minutes') >= 4);
        $this->assertTrue(Product::where('is_available', true)->distinct()->count('price_cents') >= 6);

        $this->assertTrue(DB::table('product_option_groups')->where('min_selections', '>', 0)->exists());
        $this->assertTrue(DB::table('product_option_groups')->where('min_selections', 0)->where('max_selections', '>', 0)->exists());
        $this->assertTrue(OptionChoice::where('price_delta_cents', '>', 0)->exists());
        $this->assertTrue(OptionChoice::where('price_delta_cents', '<', 0)->exists());
    }

    public function test_discovery_offers_two_cities_with_a_restaurant_in_each(): void
    {
        $this->artisan('sofra:demo-seed')->assertSuccessful();

        $cities = $this->getJson('/api/public/branches')->assertOk()->json('meta.filters.cities');
        $this->assertSame(['Lipjan', 'Prishtinë'], array_column($cities, 'name'));
        foreach (['Lipjan', 'Prishtinë'] as $city) {
            $this->assertGreaterThanOrEqual(1, count($this->getJson('/api/public/branches?city='.rawurlencode($city))->assertOk()->json('data')), "{$city} has no restaurant to show.");
        }
        $this->assertSame('Prishtinë', Branch::where('slug', 'stacion')->firstOrFail()->city);
        $this->assertSame(6, Branch::where('city', 'Lipjan')->count());

        // A database seeded before the second city existed moves the branch on the next run.
        Branch::where('slug', 'stacion')->update(['city' => 'Lipjan']);
        $this->artisan('sofra:demo-seed')->assertSuccessful();
        $this->assertSame('Prishtinë', Branch::where('slug', 'stacion')->firstOrFail()->city);
    }

    public function test_demo_orders_cover_all_required_states_pickup_modes_and_validity_rules(): void
    {
        $this->artisan('sofra:demo-seed')->assertSuccessful();

        $orders = Order::with(['items', 'payment', 'pickupToken', 'statusHistory', 'readyTimeHistory'])->get();
        $this->assertGreaterThanOrEqual(15, $orders->count());
        $this->assertSame(18, $orders->count());

        foreach (Order::ALL_STATUSES as $status) {
            $this->assertTrue($orders->contains('status', $status), "Missing order status {$status}.");
        }

        $this->assertTrue($orders->contains('pickup_mode', 'asap'));
        $this->assertTrue($orders->contains('pickup_mode', 'scheduled'));
        $this->assertTrue($orders->contains(fn (Order $order) => $order->pickup_slot_id !== null));

        $overdue = $orders->first(fn (Order $order) => $order->status === Order::STATUS_PREPARING
            && $order->estimated_ready_at_utc !== null
            && $order->estimated_ready_at_utc->lt(now()->utc()));
        $this->assertNotNull($overdue, 'Expected an overdue preparing order.');
        $this->assertTrue($overdue->readyTimeHistory->isNotEmpty());

        $overdueHistory = $overdue->readyTimeHistory->sortBy('id')->last();
        $this->assertNotNull($overdueHistory);
        $this->assertTrue($overdueHistory->new_ready_at_utc->equalTo($overdue->estimated_ready_at_utc));
        $this->assertTrue($overdueHistory->previous_ready_at_utc->lt($overdueHistory->new_ready_at_utc));
        $this->assertTrue($overdueHistory->changed_at_utc->lte($overdueHistory->new_ready_at_utc));

        $extension = $orders->flatMap(fn (Order $order) => $order->readyTimeHistory)
            ->first(fn ($history) => str_contains((string) $history->reason, 'queue is slightly longer'));
        $this->assertNotNull($extension, 'Expected a visible deadline extension fixture.');
        $this->assertTrue($extension->previous_ready_at_utc->lt($extension->new_ready_at_utc));

        foreach ($orders as $order) {
            $this->assertNotNull($order->payment, "Order {$order->id} has no payment.");
            $this->assertSame($order->total_cents, $order->items->sum('line_total_cents'));
            $this->assertSame($order->total_cents, $order->payment->amount_cents);
            $this->assertGreaterThanOrEqual(1, $order->items->count());
            $this->assertNotEmpty($order->statusHistory);
            $this->assertSame(1, $order->statusHistory->where('to_status', Order::STATUS_PENDING)->count());
            $this->assertNotNull($order->pickupToken);

            foreach ($order->items as $item) {
                $this->assertNotNull($item->product_name_snapshot);
                $this->assertSame($item->unit_price_cents * $item->quantity, $item->line_total_cents);
            }
        }

        foreach ($orders->where('status', Order::STATUS_READY) as $order) {
            $this->assertNotNull($order->packaging_confirmed_at_utc);
            $this->assertNotNull($order->packaging_confirmed_by);
            $this->assertTrue($order->items->every(fn (OrderItem $item) => $item->preparation_status === OrderItem::PREPARATION_COMPLETED));
        }

        foreach ($orders->where('status', Order::STATUS_COMPLETED) as $order) {
            $this->assertNotNull($order->completed_at_utc);
            $this->assertNotNull($order->completed_by);
            $this->assertSame(Payment::STATUS_PAID, $order->payment->status);
            $this->assertTrue($order->pickupToken->isUsed());
            $this->assertSame(1, $order->statusHistory->where('to_status', Order::STATUS_COMPLETED)->count());
            $this->assertTrue($order->items->every(fn (OrderItem $item) => $item->preparation_status === OrderItem::PREPARATION_COMPLETED));
        }

        foreach ($orders->where('status', Order::STATUS_CANCELLED) as $order) {
            if ($order->pickup_slot_id !== null) {
                $this->assertNotNull($order->capacity_released_at_utc);
            }
        }
        $this->assertTrue($orders->where('status', Order::STATUS_CANCELLED)
            ->contains(fn (Order $order) => $order->statusHistory->firstWhere('to_status', Order::STATUS_CANCELLED)?->reason !== null));
    }

    public function test_edge_cases_are_real_persisted_records(): void
    {
        $this->artisan('sofra:demo-seed')->assertSuccessful();

        $closed = Branch::whereHas('restaurant', fn ($query) => $query->where('slug', 'demo-kafe-panorama'))
            ->where('slug', 'oborr')
            ->firstOrFail();
        $this->assertSame(Branch::STATUS_SUSPENDED, $closed->status);
        $this->assertFalse($closed->pickup_enabled);

        $fullSlots = PickupSlot::whereColumn('reserved_count', 'capacity')->get();
        $this->assertCount(1, $fullSlots);
        $this->assertSame(1, $fullSlots->first()->capacity);
        $this->assertSame(1, $fullSlots->first()->reserved_count);

        $unavailable = Product::where('is_available', false)->get();
        $this->assertCount(6, $unavailable);
        $this->assertTrue($unavailable->every(fn (Product $product) => $product->menuCategory->is_active));

        $consumed = PickupToken::whereNotNull('used_at_utc')->with('order')->get();
        $this->assertCount(3, $consumed);
        $this->assertTrue($consumed->every(fn (PickupToken $token) => $token->order->status === Order::STATUS_COMPLETED));

        $pizzeriaCenter = Branch::whereHas('restaurant', fn ($query) => $query->where('slug', 'demo-pizzeria-ardhi'))
            ->where('slug', 'qender')
            ->firstOrFail();

        // The closed branch must be rejected by the real public API, not only
        // by its persisted status column.
        $this->getJson("/api/public/branches/{$closed->id}/menu")->assertNotFound();
        $listedBranchIds = collect($this->getJson('/api/public/branches?per_page=24')->assertOk()->json('data'))
            ->pluck('id');
        $this->assertNotContains($closed->id, $listedBranchIds);

        // The sold-out products must be hidden from the published menu and
        // rejected by the public cart quote that reuses MenuPrice.
        $menu = $this->getJson("/api/public/branches/{$pizzeriaCenter->id}/menu")->assertOk();
        $publishedSlugs = collect($menu->json('data.categories'))
            ->flatMap(fn (array $category) => $category['products'])
            ->pluck('slug');
        $this->assertNotContains('demo-menu-item-5', $publishedSlugs);

        $soldOut = Product::where('branch_id', $pizzeriaCenter->id)->where('slug', 'demo-menu-item-5')->firstOrFail();
        $quote = $this->postJson("/api/public/branches/{$pizzeriaCenter->id}/cart/quote", [
            'lines' => [[
                'id' => 'demo-sold-out',
                'product_id' => $soldOut->id,
                'choice_ids' => [],
                'quantity' => 1,
                'note' => null,
            ]],
        ])->assertOk();
        $this->assertFalse($quote->json('data.valid'));
        $this->assertStringContainsString('unavailable', (string) $quote->json('data.lines.0.reason'));

        // The full slot must report zero availability and reject a real
        // subsequent reservation through the order-placement endpoint.
        $fullSlot = $fullSlots->first();
        $slotBranch = $fullSlot->branch;
        $slotDate = $fullSlot->starts_at_utc->copy()->setTimezone($slotBranch->timezone)->toDateString();
        $slots = collect($this->getJson("/api/public/branches/{$slotBranch->id}/pickup-slots?date={$slotDate}")
            ->assertOk()
            ->json('data'));
        $matching = $slots->first(fn (array $slot) => Carbon::parse($slot['starts_at'])->utc()->equalTo($fullSlot->starts_at_utc));
        $this->assertNotNull($matching, 'The full slot is missing from the public availability response.');
        $this->assertFalse($matching['available']);
        $this->assertSame(0, $matching['remaining']);

        $customer = User::where('email', 'customer-two@demo.sofra.invalid')->firstOrFail();
        $product = Product::where('branch_id', $slotBranch->id)->where('slug', 'demo-menu-item-4')->firstOrFail();
        $this->actingAs($customer)->postJson('/api/orders', [
            'branch_id' => $slotBranch->id,
            'pickup_mode' => 'scheduled',
            'scheduled_slot_start' => $fullSlot->starts_at_utc->copy()->setTimezone($slotBranch->timezone)->toIso8601String(),
            'expected_total_cents' => $product->price_cents,
            'lines' => [[
                'product_id' => $product->id,
                'choice_ids' => [],
                'quantity' => 1,
                'note' => null,
            ]],
        ], ['Idempotency-Key' => 'demo-review-full-slot'])->assertStatus(409)->assertJsonPath('code', 'slot_full');

        $this->assertSame(18, Order::count());
        $this->assertSame(1, $fullSlot->fresh()->reserved_count);
    }

    public function test_scheduled_slots_never_cross_the_demo_opening_day(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-11-30 22:30:00', 'Europe/Belgrade'));

        try {
            $this->artisan('sofra:demo-seed')->assertSuccessful();
        } finally {
            Carbon::setTestNow();
        }

        $slots = PickupSlot::with('branch')->get();
        $this->assertTrue($slots->isNotEmpty());
        foreach ($slots as $slot) {
            $local = $slot->starts_at_utc->copy()->setTimezone($slot->branch->timezone);
            $end = $local->copy()->addMinutes($slot->branch->slot_interval_minutes);
            $this->assertTrue(
                $end->lte($local->copy()->setTime(23, 59, 0)),
                "Slot {$slot->id} crosses the demo opening day.",
            );
        }
    }

    public function test_two_consecutive_runs_are_idempotent_and_preserve_non_demo_records(): void
    {
        $category = BusinessCategory::factory()->create(['slug' => 'independent-cafe', 'name' => 'Independent Cafe']);
        $restaurant = Restaurant::factory()->create([
            'business_category_id' => $category->id,
            'slug' => 'independent-restaurant',
            'name' => 'Independent Restaurant',
            'description' => 'A manually created record outside the demo namespace.',
        ]);
        $branch = Branch::factory()->create([
            'restaurant_id' => $restaurant->id,
            'slug' => 'independent-branch',
            'name' => 'Independent Branch',
        ]);
        $user = User::factory()->create(['email' => 'independent@example.com']);
        $untouched = [
            'category' => $category->fresh()->toJson(),
            'restaurant' => $restaurant->fresh()->toJson(),
            'branch' => $branch->fresh()->toJson(),
            'user' => $user->fresh()->toJson(),
        ];

        $this->artisan('sofra:demo-seed')->assertSuccessful();

        $tables = ['business_categories', 'restaurants', 'branches', 'users', 'staff_memberships', 'menu_categories',
            'stations', 'option_groups', 'option_choices', 'products', 'product_option_groups', 'orders',
            'order_items', 'order_item_options', 'order_status_history', 'ready_time_history',
            'order_item_preparation_events', 'payments', 'pickup_tokens', 'pickup_slots', 'idempotency_keys', 'notifications'];
        $first = [];
        foreach ($tables as $table) {
            $first[$table] = DB::table($table)->count();
        }
        $completionRows = DB::table('order_status_history')->where('to_status', Order::STATUS_COMPLETED)->count();
        $usedTokens = DB::table('pickup_tokens')->whereNotNull('used_at_utc')->count();
        $completedOrders = Order::where('status', Order::STATUS_COMPLETED)->count();

        $this->artisan('sofra:demo-seed')->assertSuccessful();

        foreach ($tables as $table) {
            $this->assertSame($first[$table], DB::table($table)->count(), "Table {$table} changed on a repeat run.");
        }
        $this->assertSame($completionRows, DB::table('order_status_history')->where('to_status', Order::STATUS_COMPLETED)->count());
        $this->assertSame($usedTokens, DB::table('pickup_tokens')->whereNotNull('used_at_utc')->count());
        $this->assertSame($completedOrders, Order::where('status', Order::STATUS_COMPLETED)->count());
        $this->assertSame($completionRows, $completedOrders);

        foreach ($untouched as $key => $json) {
            $this->assertSame($json, match ($key) {
                'category' => $category->fresh()->toJson(),
                'restaurant' => $restaurant->fresh()->toJson(),
                'branch' => $branch->fresh()->toJson(),
                'user' => $user->fresh()->toJson(),
            });
        }
    }

    public function test_existing_test_database_safety_guard_still_rejects_unsafe_targets(): void
    {
        $safe = [
            'default' => 'sqlite',
            'connections' => ['sqlite' => ['driver' => 'sqlite', 'database' => ':memory:']],
        ];
        TestDatabaseSafety::assertSafe($safe);
        $this->assertTrue(true);

        foreach ([
            ['default' => 'mysql', 'connections' => ['mysql' => ['driver' => 'mysql', 'database' => 'praktika_p2', 'host' => '127.0.0.1']]],
            ['default' => 'mysql', 'connections' => ['mysql' => ['driver' => 'mysql', 'database' => 'praktika_p2_test', 'host' => '127.0.0.1', 'url' => 'mysql://unsafe']]],
            ['default' => 'sqlite', 'connections' => ['sqlite' => ['driver' => 'sqlite', 'database' => ':memory:', 'read' => []]]],
        ] as $unsafe) {
            try {
                TestDatabaseSafety::assertSafe($unsafe);
                $this->fail('Unsafe database configuration was accepted.');
            } catch (RuntimeException) {
                $this->assertTrue(true);
            }
        }
    }
}
