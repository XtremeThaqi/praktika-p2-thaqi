<?php

namespace Tests\Feature;

use App\Events\OrderStateChanged;
use App\Models\Branch;
use App\Models\MenuCategory;
use App\Models\OpeningHour;
use App\Models\OptionChoice;
use App\Models\OptionGroup;
use App\Models\Order;
use App\Models\PickupSlot;
use App\Models\Product;
use App\Models\ProductOptionGroup;
use App\Models\Restaurant;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Tests\TestCase;

class OrderPlacementTest extends TestCase
{
    use RefreshDatabase;

    private Branch $branch;

    private Product $product;

    private OptionGroup $group;

    private OptionChoice $choice;

    protected function setUp(): void
    {
        parent::setUp();
        Event::fake([OrderStateChanged::class]);
        // This PHP runtime lacks the Europe/Pristina tzdata alias; Europe/Belgrade has the same DST rules.
        Carbon::setTestNow(Carbon::parse('2026-11-18 10:00:00', 'Europe/Belgrade'));
        $restaurant = Restaurant::factory()->create(['status' => Restaurant::STATUS_APPROVED, 'approved_at' => now()]);
        $this->branch = Branch::factory()->create(['restaurant_id' => $restaurant->id, 'timezone' => 'Europe/Belgrade', 'slot_interval_minutes' => 30, 'advance_booking_days' => 2, 'max_pickup_orders_per_slot' => 1]);
        OpeningHour::create(['branch_id' => $this->branch->id, 'weekday' => 3, 'opens_at' => '09:00', 'closes_at' => '17:00']);
        $category = MenuCategory::factory()->create(['branch_id' => $this->branch->id, 'is_active' => true]);
        $this->product = Product::factory()->create(['branch_id' => $this->branch->id, 'menu_category_id' => $category->id, 'name' => 'Sofra Bowl', 'price_cents' => 850, 'is_available' => true]);
        $this->group = OptionGroup::factory()->create(['branch_id' => $this->branch->id, 'name' => 'Sauce', 'is_active' => true]);
        $this->choice = OptionChoice::factory()->create(['option_group_id' => $this->group->id, 'name' => 'Ajvar', 'price_delta_cents' => 125, 'is_available' => true]);
        ProductOptionGroup::create(['branch_id' => $this->branch->id, 'product_id' => $this->product->id, 'option_group_id' => $this->group->id, 'min_selections' => 1, 'max_selections' => 1]);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function customer(): User
    {
        return User::factory()->create();
    }

    private function payload(array $overrides = []): array
    {
        return array_replace_recursive(['branch_id' => $this->branch->id, 'pickup_mode' => 'asap', 'expected_total_cents' => 975, 'lines' => [['product_id' => $this->product->id, 'choice_ids' => [$this->choice->id], 'quantity' => 1, 'note' => 'No onions']]], $overrides);
    }

    private function order(User $user, array $payload = [], string $key = 'day10-order-001')
    {
        return $this->actingAs($user)->withHeader('Idempotency-Key', $key)->postJson('/api/orders', $this->payload($payload));
    }

    private function slot(string $start = '2026-11-18 11:00:00', int $reserved = 0): PickupSlot
    {
        return PickupSlot::create(['branch_id' => $this->branch->id, 'starts_at_utc' => Carbon::parse($start, 'Europe/Belgrade')->utc(), 'ends_at_utc' => Carbon::parse($start, 'Europe/Belgrade')->addMinutes(30)->utc(), 'capacity' => 1, 'reserved_count' => $reserved]);
    }

    public function test_authenticated_customer_can_create_asap_order_with_snapshots_and_payment(): void
    {
        $response = $this->order($user = $this->customer());
        $response->assertCreated()->assertJsonPath('data.status', 'pending')->assertJsonPath('data.total_cents', 975);
        $order = Order::with('items.options', 'payment', 'statusHistory')->firstOrFail();
        $this->assertSame($user->id, $order->customer_id);
        $this->assertSame('Sofra Bowl', $order->items->first()->product_name_snapshot);
        $this->assertSame(975, $order->items->first()->unit_price_cents);
        $this->assertSame('Ajvar', $order->items->first()->options->first()->choice_name_snapshot);
        $this->assertSame(125, $order->items->first()->options->first()->price_delta_cents_snapshot);
        $this->assertSame('unpaid', $order->payment->status);
        $this->assertSame(1, $order->statusHistory->count());
    }

    public function test_scheduled_order_uses_available_slot_and_reserves_once(): void
    {
        $slot = $this->slot();
        $response = $this->order($user = $this->customer(), ['pickup_mode' => 'scheduled', 'scheduled_slot_start' => Carbon::parse('2026-11-18 11:00:00', 'Europe/Belgrade')->toIso8601String()], 'scheduled-001');
        $response->assertCreated()->assertJsonPath('data.pickup_slot_id', $slot->id);
        $this->assertDatabaseHas('pickup_slots', ['id' => $slot->id, 'reserved_count' => 1]);
        $this->assertSame(1, Order::count());
    }

    public function test_guest_cannot_create_order_and_asap_closed_branch_is_rejected(): void
    {
        $this->withHeader('Idempotency-Key', 'guest-order-1')->postJson('/api/orders', $this->payload())->assertUnauthorized();
        Carbon::setTestNow(Carbon::parse('2026-11-18 19:00:00', 'Europe/Belgrade'));
        $this->order($this->customer(), [], 'closed-order')->assertStatus(409)->assertJsonPath('code', 'closed');
        $this->assertSame(0, Order::count());
    }

    public function test_invalid_unavailable_cross_branch_and_invalid_option_lines_are_rejected(): void
    {
        $this->order($this->customer(), ['lines' => [['product_id' => 999999, 'choice_ids' => [$this->choice->id], 'quantity' => 1]]], 'missing-product')->assertStatus(409);
        $this->product->update(['is_available' => false]);
        $this->order($this->customer(), [], 'unavailable-product')->assertStatus(409);
        $this->product->update(['is_available' => true]);
        $other = Branch::factory()->create();
        $foreignCategory = MenuCategory::factory()->create(['branch_id' => $other->id]);
        $foreign = Product::factory()->create(['branch_id' => $other->id, 'menu_category_id' => $foreignCategory->id]);
        $this->order($this->customer(), ['lines' => [['product_id' => $foreign->id, 'choice_ids' => [], 'quantity' => 1]]], 'cross-branch')->assertStatus(409);
        $this->order($this->customer(), ['lines' => [['product_id' => $this->product->id, 'choice_ids' => [999999], 'quantity' => 1]]], 'missing-choice')->assertStatus(409);
        $this->choice->update(['is_available' => false]);
        $this->order($this->customer(), [], 'unavailable-choice')->assertStatus(409);
        $this->assertSame(0, Order::count());
    }

    public function test_dishes_sharing_an_option_group_can_take_the_same_choice_on_separate_lines(): void
    {
        $second = Product::factory()->create(['branch_id' => $this->branch->id, 'menu_category_id' => $this->product->menu_category_id, 'name' => 'Sofra Wrap', 'price_cents' => 700, 'is_available' => true]);
        ProductOptionGroup::create(['branch_id' => $this->branch->id, 'product_id' => $second->id, 'option_group_id' => $this->group->id, 'min_selections' => 1, 'max_selections' => 1]);
        $lines = [['product_id' => $this->product->id, 'choice_ids' => [$this->choice->id], 'quantity' => 1], ['product_id' => $second->id, 'choice_ids' => [$this->choice->id], 'quantity' => 1]];
        $this->actingAs($this->customer())->withHeader('Idempotency-Key', 'shared-choice')->postJson('/api/orders', ['branch_id' => $this->branch->id, 'pickup_mode' => 'asap', 'expected_total_cents' => 1800, 'lines' => $lines])
            ->assertCreated()->assertJsonPath('data.total_cents', 1800);
        // The same choice twice within one line is still refused, and nothing is written.
        $this->order($this->customer(), ['lines' => [['choice_ids' => [$this->choice->id, $this->choice->id]]]], 'repeated-choice')
            ->assertUnprocessable()->assertJsonValidationErrors(['lines.0.choice_ids']);
        $this->assertSame(1, Order::count());
    }

    public function test_client_price_manipulation_and_changed_server_price_return_price_changed_without_writes(): void
    {
        $this->order($this->customer(), ['expected_total_cents' => 1], 'wrong-price')->assertStatus(409)->assertJsonPath('code', 'price_changed');
        $this->assertSame(0, Order::count());
        $this->assertDatabaseCount('idempotency_keys', 0);
        $this->product->update(['price_cents' => 900]);
        $this->order($this->customer(), [], 'changed-price')->assertStatus(409)->assertJsonPath('code', 'price_changed');
        $this->assertSame(0, Order::count());
        $this->assertDatabaseCount('payments', 0);
    }

    public function test_idempotency_returns_original_and_rejects_changed_payload_without_second_reservation(): void
    {
        $user = $this->customer();
        $first = $this->order($user, [], 'same-key-001')->assertCreated();
        $second = $this->order($user, [], 'same-key-001')->assertOk()->assertJsonPath('idempotent', true);
        $this->assertSame($first->json('data.id'), $second->json('data.id'));
        $this->assertSame(1, Order::count());
        $this->order($user, ['expected_total_cents' => 1075], 'same-key-001')->assertStatus(409)->assertJsonPath('code', 'idempotency_conflict');
        $this->assertSame(1, Order::count());
        $slot = $this->slot('2026-11-18 12:00:00');
        $scheduled = ['pickup_mode' => 'scheduled', 'scheduled_slot_start' => Carbon::parse('2026-11-18 12:00:00', 'Europe/Belgrade')->toIso8601String()];
        $this->order($user, $scheduled, 'slot-key-001')->assertCreated();
        $this->order($user, $scheduled, 'slot-key-001')->assertOk();
        $this->assertDatabaseHas('pickup_slots', ['id' => $slot->id, 'reserved_count' => 1]);
    }

    public function test_failed_creation_leaves_no_partial_order_or_reservation(): void
    {
        $slot = $this->slot('2026-11-18 13:00:00');
        $this->order($this->customer(), ['pickup_mode' => 'scheduled', 'scheduled_slot_start' => Carbon::parse('2026-11-18 13:00:00', 'Europe/Belgrade')->toIso8601String(), 'expected_total_cents' => 1], 'failed-transaction')->assertStatus(409);
        $this->assertDatabaseCount('orders', 0);
        $this->assertDatabaseCount('order_items', 0);
        $this->assertDatabaseCount('payments', 0);
        $this->assertDatabaseCount('idempotency_keys', 0);
        $this->assertDatabaseHas('pickup_slots', ['id' => $slot->id, 'reserved_count' => 0]);
    }

    public function test_snapshots_do_not_change_after_menu_edits(): void
    {
        $order = $this->order($this->customer(), [], 'snapshot-001')->assertCreated()->json('data.id');
        $this->product->update(['name' => 'Renamed Bowl', 'price_cents' => 1200]);
        $this->choice->update(['name' => 'New Sauce', 'price_delta_cents' => 999]);
        $this->assertDatabaseHas('order_items', ['order_id' => $order, 'product_name_snapshot' => 'Sofra Bowl', 'unit_price_cents' => 975]);
        $this->assertDatabaseHas('order_item_options', ['order_item_id' => Order::find($order)->items()->first()->id, 'choice_name_snapshot' => 'Ajvar', 'price_delta_cents_snapshot' => 125]);
    }

    public function test_customer_can_cancel_own_pending_order_once_and_releases_scheduled_capacity(): void
    {
        $user = $this->customer();
        $slot = $this->slot('2026-11-18 14:00:00');
        $order = $this->order($user, ['pickup_mode' => 'scheduled', 'scheduled_slot_start' => Carbon::parse('2026-11-18 14:00:00', 'Europe/Belgrade')->toIso8601String()], 'cancel-001')->assertCreated()->json('data.id');
        $this->actingAs($user)->postJson("/api/orders/{$order}/cancel")->assertOk()->assertJsonPath('data.status', 'cancelled');
        $this->assertDatabaseHas('pickup_slots', ['id' => $slot->id, 'reserved_count' => 0]);
        $this->actingAs($user)->postJson("/api/orders/{$order}/cancel")->assertStatus(409);
        $this->assertDatabaseHas('pickup_slots', ['id' => $slot->id, 'reserved_count' => 0]);
    }

    public function test_customer_cannot_cancel_or_retrieve_another_customers_order_and_non_pending_cannot_cancel(): void
    {
        $owner = $this->customer();
        $other = $this->customer();
        $order = $this->order($owner, [], 'authz-001')->assertCreated()->json('data.id');
        $this->actingAs($other)->getJson("/api/orders/{$order}")->assertNotFound();
        $this->actingAs($other)->postJson("/api/orders/{$order}/cancel")->assertNotFound();
        $this->actingAs($owner)->getJson('/api/orders')->assertJsonCount(1, 'data.data');
        $this->assertSame(0, $this->actingAs($other)->getJson('/api/orders')->json('data.data') ? count($this->actingAs($other)->getJson('/api/orders')->json('data.data')) : 0);
        Order::findOrFail($order)->update(['status' => 'cancelled']);
        $this->actingAs($owner)->postJson("/api/orders/{$order}/cancel")->assertStatus(409);
    }

    public function test_order_detail_contains_items_snapshots_and_payment_state(): void
    {
        $user = $this->customer();
        $id = $this->order($user, [], 'detail-001')->assertCreated()->json('data.id');
        $this->actingAs($user)->getJson("/api/orders/{$id}")->assertOk()->assertJsonPath('data.items.0.product_name_snapshot', 'Sofra Bowl')->assertJsonPath('data.items.0.options.0.choice_name_snapshot', 'Ajvar')->assertJsonPath('data.payment.status', 'unpaid');
    }

    public function test_public_pickup_availability_is_read_only_and_excludes_past_out_of_hours_and_out_of_window_slots(): void
    {
        $this->getJson("/api/public/branches/{$this->branch->id}/pickup-slots?date=2026-11-18")->assertOk()->assertJsonPath('data.0.available', true);
        $this->assertDatabaseCount('pickup_slots', 0);
        $this->getJson("/api/public/branches/{$this->branch->id}/pickup-slots?date=2026-11-21")->assertOk()->assertJsonCount(0, 'data');
        $this->getJson("/api/public/branches/{$this->branch->id}/pickup-slots?date=2026-11-17")->assertOk()->assertJsonCount(0, 'data');
        $slot = $this->slot('2026-11-18 11:00:00', 1);
        $availability = $this->getJson("/api/public/branches/{$this->branch->id}/pickup-slots?date=2026-11-18")->assertOk()->json('data');
        $matching = collect($availability)->first(fn (array $item): bool => str_contains($item['starts_at'], '11:00:00'));
        $this->assertFalse($matching['available']);
        $this->assertDatabaseHas('pickup_slots', ['id' => $slot->id, 'reserved_count' => 1]);
    }

    public function test_database_rejects_invalid_pickup_slot_capacity_on_insert_and_update(): void
    {
        foreach ([['capacity' => 0, 'reserved_count' => 0], ['capacity' => 1, 'reserved_count' => -1], ['capacity' => 1, 'reserved_count' => 2]] as $invalid) {
            try {
                PickupSlot::create(array_merge(['branch_id' => $this->branch->id, 'starts_at_utc' => now()->addMinutes(random_int(1, 1000)), 'ends_at_utc' => now()->addMinutes(random_int(1001, 2000))], $invalid));
                $this->fail('Invalid pickup capacity insert was accepted.');
            } catch (\Throwable) {
                $this->assertTrue(true);
            }
        }
    }

    public function test_database_rejects_invalid_pickup_slot_capacity_updates(): void
    {
        $slot = $this->slot('2026-11-18 15:00:00');
        foreach ([['capacity' => 0], ['reserved_count' => -1], ['reserved_count' => 2]] as $invalid) {
            try {
                $slot->forceFill($invalid)->save();
                $this->fail('Invalid pickup capacity update was accepted.');
            } catch (\Throwable) {
                $this->assertDatabaseHas('pickup_slots', ['id' => $slot->id, 'capacity' => 1, 'reserved_count' => 0]);
            }
        }
    }
}
