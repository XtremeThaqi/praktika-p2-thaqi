<?php

namespace Tests\Feature;

use App\Events\OrderStateChanged;
use App\Models\Branch;
use App\Models\MenuCategory;
use App\Models\OpeningHour;
use App\Models\Order;
use App\Models\OrderStatusHistory;
use App\Models\PickupSlot;
use App\Models\Product;
use App\Models\ReadyTimeHistory;
use App\Models\Restaurant;
use App\Models\StaffMembership;
use App\Models\Station;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Event;
use Tests\TestCase;

class OrderManagementTest extends TestCase
{
    use RefreshDatabase;

    private Branch $branch;

    private Branch $otherBranch;

    private Station $grill;

    private Station $drinks;

    private Product $grillProduct;

    private Product $drinkProduct;

    private User $manager;

    private User $kitchenGrill;

    private User $kitchenDrinks;

    private User $kitchenAll;

    private User $pickup;

    private int $sequence = 0;

    protected function setUp(): void
    {
        parent::setUp();
        Event::fake([OrderStateChanged::class]);

        // This PHP runtime lacks the Europe/Pristina tzdata alias; Europe/Belgrade has the same DST rules.
        Carbon::setTestNow(Carbon::parse('2026-11-19 10:00:00', 'Europe/Belgrade'));

        $restaurant = Restaurant::factory()->create(['status' => Restaurant::STATUS_APPROVED, 'approved_at' => now()]);
        $this->branch = Branch::factory()->create([
            'restaurant_id' => $restaurant->id,
            'timezone' => 'Europe/Belgrade',
            'slot_interval_minutes' => 30,
            'advance_booking_days' => 2,
            'max_pickup_orders_per_slot' => 2,
        ]);
        $this->otherBranch = Branch::factory()->create(['restaurant_id' => $restaurant->id]);
        OpeningHour::create(['branch_id' => $this->branch->id, 'weekday' => 4, 'opens_at' => '09:00', 'closes_at' => '17:00']);

        $category = MenuCategory::factory()->create(['branch_id' => $this->branch->id]);
        $this->grill = Station::factory()->create(['branch_id' => $this->branch->id, 'name' => 'Grill']);
        $this->drinks = Station::factory()->create(['branch_id' => $this->branch->id, 'name' => 'Drinks']);
        $this->grillProduct = Product::factory()->create([
            'branch_id' => $this->branch->id,
            'menu_category_id' => $category->id,
            'station_id' => $this->grill->id,
            'name' => 'Grilled plate',
            'price_cents' => 800,
            'is_available' => true,
        ]);
        $this->drinkProduct = Product::factory()->create([
            'branch_id' => $this->branch->id,
            'menu_category_id' => $category->id,
            'station_id' => $this->drinks->id,
            'name' => 'Lemonade',
            'price_cents' => 300,
            'is_available' => true,
        ]);

        $this->manager = $this->staffMember(StaffMembership::ROLE_MANAGER);
        $this->kitchenGrill = $this->staffMember(StaffMembership::ROLE_KITCHEN, $this->grill);
        $this->kitchenDrinks = $this->staffMember(StaffMembership::ROLE_KITCHEN, $this->drinks);
        $this->kitchenAll = $this->staffMember(StaffMembership::ROLE_KITCHEN);
        $this->pickup = $this->staffMember(StaffMembership::ROLE_PICKUP);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function staffMember(string $role, ?Station $station = null): User
    {
        $user = User::factory()->create();
        StaffMembership::factory()->create([
            'user_id' => $user->id,
            'branch_id' => $this->branch->id,
            'role' => $role,
            'station_id' => $station?->id,
        ]);

        return $user;
    }

    private function admin(): User
    {
        $user = User::factory()->create();
        $user->forceFill(['is_platform_admin' => true])->save();

        return $user;
    }

    private function customer(): User
    {
        return User::factory()->create();
    }

    private function slot(string $time = '12:00'): PickupSlot
    {
        $start = Carbon::parse('2026-11-19 '.$time, 'Europe/Belgrade')->utc();
        $end = $start->copy()->addMinutes(30);

        return PickupSlot::create([
            'branch_id' => $this->branch->id,
            'starts_at_utc' => $start,
            'ends_at_utc' => $end,
            'capacity' => 2,
            'reserved_count' => 0,
        ]);
    }

    /** @param list<Product> $products */
    private function placeOrder(User $customer, array $products = [], ?PickupSlot $slot = null): int
    {
        $products = $products ?: [$this->grillProduct];
        $lines = array_map(fn (Product $product) => [
            'product_id' => $product->id,
            'choice_ids' => [],
            'quantity' => 1,
        ], $products);
        $payload = [
            'branch_id' => $this->branch->id,
            'pickup_mode' => $slot ? 'scheduled' : 'asap',
            'expected_total_cents' => array_sum(array_map(fn (Product $product) => $product->price_cents, $products)),
            'lines' => $lines,
        ];
        if ($slot) {
            $payload['scheduled_slot_start'] = $slot->starts_at_utc->toIso8601String();
        }

        $response = $this->actingAs($customer)
            ->withHeader('Idempotency-Key', 'management-order-'.(++$this->sequence))
            ->postJson('/api/orders', $payload);
        $response->assertCreated();

        return $response->json('data.id');
    }

    private function readyAt(int $minutes = 30): string
    {
        return now()->addMinutes($minutes)->utc()->toIso8601String();
    }

    private function managerUrl(int $orderId, string $suffix = ''): string
    {
        return "/api/manage/branches/{$this->branch->id}/orders/{$orderId}{$suffix}";
    }

    private function kitchenUrl(int $orderId, string $suffix = ''): string
    {
        return "/api/kitchen/branches/{$this->branch->id}/orders/{$orderId}{$suffix}";
    }

    public function test_manager_lists_accepts_and_changes_deadline_with_history(): void
    {
        $orderId = $this->placeOrder($this->customer());

        $this->actingAs($this->manager)
            ->getJson("/api/manage/branches/{$this->branch->id}/orders")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.status', 'pending')
            ->assertJsonPath('data.0.items.0.station_id', $this->grill->id)
            ->assertJsonPath('data.0.items.0.station_name_snapshot', 'Grill');

        $acceptedReadyAt = now()->addMinutes(25)->utc()->toIso8601String();
        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($orderId, '/accept'), ['estimated_ready_at' => $acceptedReadyAt])
            ->assertOk()
            ->assertJsonPath('data.status', 'accepted')
            ->assertJsonPath('data.estimated_ready_at_utc', Carbon::parse($acceptedReadyAt)->toIso8601String());

        $this->assertDatabaseHas('order_status_history', [
            'order_id' => $orderId,
            'version' => 2,
            'from_status' => 'pending',
            'to_status' => 'accepted',
            'changed_by' => $this->manager->id,
        ]);

        $newReadyAt = now()->addMinutes(45)->utc()->toIso8601String();
        $this->actingAs($this->manager)
            ->patchJson($this->managerUrl($orderId, '/estimated-ready-at'), [
                'estimated_ready_at' => $newReadyAt,
                'reason' => 'Oven delay during dinner service',
            ])
            ->assertOk()
            ->assertJsonPath('data.estimated_ready_at_utc', Carbon::parse($newReadyAt)->toIso8601String())
            ->assertJsonPath('data.ready_time_history.0.reason', 'Oven delay during dinner service')
            ->assertJsonPath('data.ready_time_history.0.changed_by.id', $this->manager->id);

        $history = ReadyTimeHistory::firstOrFail();
        $this->assertTrue($history->previous_ready_at_utc->equalTo(Carbon::parse($acceptedReadyAt)));
        $this->assertTrue($history->new_ready_at_utc->equalTo(Carbon::parse($newReadyAt)));

        $this->actingAs($this->manager)
            ->patchJson($this->managerUrl($orderId, '/estimated-ready-at'), [
                'estimated_ready_at' => $newReadyAt,
                'reason' => 'Same time should not be recorded twice',
            ])
            ->assertUnprocessable();
        $this->assertDatabaseCount('ready_time_history', 1);
    }

    public function test_kitchen_changes_ready_time_with_the_same_rules_and_history_as_the_manager(): void
    {
        $customer = $this->customer();
        $orderId = $this->placeOrder($customer);
        $url = $this->kitchenUrl($orderId, '/estimated-ready-at');

        // Pending orders have no ready time yet: the same rule as for the manager.
        $this->actingAs($this->kitchenAll)
            ->patchJson($url, ['estimated_ready_at' => $this->readyAt(40), 'reason' => 'Oven is running behind'])
            ->assertConflict();

        $acceptedReadyAt = $this->readyAt(25);
        $this->actingAs($this->manager)->postJson($this->managerUrl($orderId, '/accept'), ['estimated_ready_at' => $acceptedReadyAt])->assertOk();

        $this->actingAs($this->kitchenAll)->patchJson($url, ['estimated_ready_at' => $this->readyAt(40)])->assertUnprocessable()->assertJsonValidationErrors('reason');
        $this->actingAs($this->kitchenAll)->patchJson($url, ['estimated_ready_at' => $this->readyAt(40), 'reason' => 'short'])->assertUnprocessable()->assertJsonValidationErrors('reason');
        $this->actingAs($this->kitchenAll)->patchJson($url, ['estimated_ready_at' => now()->subMinute()->utc()->toIso8601String(), 'reason' => 'Oven is running behind'])->assertUnprocessable()->assertJsonValidationErrors('estimated_ready_at');
        $this->actingAs($this->kitchenAll)->patchJson($url, ['estimated_ready_at' => $acceptedReadyAt, 'reason' => 'Oven is running behind'])->assertUnprocessable()->assertJsonValidationErrors('estimated_ready_at');
        $this->assertDatabaseCount('ready_time_history', 0);

        $newReadyAt = $this->readyAt(35);
        $this->actingAs($this->kitchenAll)
            ->patchJson($url, ['estimated_ready_at' => $newReadyAt, 'reason' => '  Oven is running behind  '])
            ->assertOk()
            ->assertJsonPath('data.estimated_ready_at_utc', Carbon::parse($newReadyAt)->toIso8601String())
            ->assertJsonPath('data.ready_time_history.0.reason', 'Oven is running behind')
            ->assertJsonPath('data.ready_time_history.0.changed_by.id', $this->kitchenAll->id);

        $history = ReadyTimeHistory::firstOrFail();
        $this->assertSame($this->kitchenAll->id, $history->changed_by);
        $this->assertTrue($history->previous_ready_at_utc->equalTo(Carbon::parse($acceptedReadyAt)));
        $this->assertTrue($history->new_ready_at_utc->equalTo(Carbon::parse($newReadyAt)));
        Event::assertDispatched(fn (OrderStateChanged $event) => $event->orderId === $orderId && $event->changeType === 'deadline_changed');
        $this->assertTrue($customer->notifications()->get()->contains(fn ($notification) => ($notification->data['kind'] ?? null) === 'deadline_changed'));

        // While preparing it can still move; the customer and the manager see the same history.
        $this->actingAs($this->kitchenAll)->postJson($this->kitchenUrl($orderId, '/start'))->assertOk();
        $this->actingAs($this->kitchenGrill)
            ->patchJson($url, ['estimated_ready_at' => $this->readyAt(45), 'reason' => 'Grill needs ten more minutes'])
            ->assertOk();
        $this->assertDatabaseCount('ready_time_history', 2);
        $this->actingAs($customer)->getJson("/api/orders/{$orderId}")->assertOk()
            ->assertJsonPath('data.estimated_ready_at_utc', Carbon::parse($this->readyAt(45))->toIso8601String())
            ->assertJsonCount(2, 'data.ready_time_history');
    }

    public function test_only_kitchen_staff_of_that_branch_and_station_can_change_the_ready_time_from_the_kitchen(): void
    {
        $orderId = $this->placeOrder($this->customer());
        $this->actingAs($this->manager)->postJson($this->managerUrl($orderId, '/accept'), ['estimated_ready_at' => $this->readyAt(25)])->assertOk();
        $url = $this->kitchenUrl($orderId, '/estimated-ready-at');
        $body = fn (int $minutes) => ['estimated_ready_at' => $this->readyAt($minutes), 'reason' => 'Oven is running behind'];

        $otherKitchen = User::factory()->create();
        StaffMembership::factory()->create(['user_id' => $otherKitchen->id, 'branch_id' => $this->otherBranch->id, 'role' => StaffMembership::ROLE_KITCHEN]);
        $inactiveKitchen = User::factory()->create();
        StaffMembership::factory()->create(['user_id' => $inactiveKitchen->id, 'branch_id' => $this->branch->id, 'role' => StaffMembership::ROLE_KITCHEN, 'is_active' => false]);

        // Kitchen staff of another branch, the manager and pickup staff use the kitchen route: refused, and the order looks missing.
        foreach ([$otherKitchen, $inactiveKitchen, $this->manager, $this->pickup, $this->customer()] as $user) {
            $this->actingAs($user)->patchJson($url, $body(40))->assertNotFound();
        }
        // A kitchen account of another branch can't reach this order through its own branch either.
        $this->actingAs($otherKitchen)
            ->patchJson("/api/kitchen/branches/{$this->otherBranch->id}/orders/{$orderId}/estimated-ready-at", $body(40))
            ->assertNotFound();
        // A station cook only for orders with items at their station (this one is grill only).
        $this->actingAs($this->kitchenDrinks)->patchJson($url, $body(40))->assertNotFound();
        $this->assertDatabaseCount('ready_time_history', 0);

        $this->actingAs($this->kitchenGrill)->patchJson($url, $body(40))->assertOk();
        $this->assertDatabaseCount('ready_time_history', 1);
    }

    public function test_suggested_ready_time_uses_the_longest_dish_and_falls_back_to_the_branch_default(): void
    {
        $this->branch->forceFill(['default_prep_minutes' => 25])->save();
        $this->grillProduct->forceFill(['prep_minutes' => 18])->save();
        $this->drinkProduct->forceFill(['prep_minutes' => 4])->save();
        $both = $this->placeOrder($this->customer(), [$this->grillProduct, $this->drinkProduct]);

        // Dishes are prepared in parallel: 18 minutes, not 18 + 4.
        $this->actingAs($this->manager)->getJson($this->managerUrl($both))->assertOk()->assertJsonPath('data.suggested_prep_minutes', 18);
        $this->actingAs($this->manager)->postJson($this->managerUrl($both, '/accept'), ['estimated_ready_at' => $this->readyAt(25)])->assertOk();
        // A station cook sees only their items, but the suggestion is still for the whole order.
        $this->actingAs($this->kitchenDrinks)->getJson($this->kitchenUrl($both))->assertOk()->assertJsonPath('data.suggested_prep_minutes', 18);

        $this->grillProduct->forceFill(['prep_minutes' => 0])->save();
        $this->drinkProduct->forceFill(['prep_minutes' => 0])->save();
        $this->actingAs($this->manager)->getJson($this->managerUrl($both))->assertOk()->assertJsonPath('data.suggested_prep_minutes', 25);
    }

    public function test_manager_reject_requires_reason_releases_capacity_once_and_closes_the_order(): void
    {
        $slot = $this->slot();
        $orderId = $this->placeOrder($this->customer(), [$this->grillProduct], $slot);
        $this->assertDatabaseHas('pickup_slots', ['id' => $slot->id, 'reserved_count' => 1]);

        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($orderId, '/reject'), [])
            ->assertUnprocessable();
        $this->assertSame('pending', Order::findOrFail($orderId)->status);

        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($orderId, '/reject'), ['reason' => 'Kitchen is at capacity tonight'])
            ->assertOk()
            ->assertJsonPath('data.status', 'rejected');

        $order = Order::findOrFail($orderId);
        $this->assertNotNull($order->capacity_released_at_utc);
        $this->assertDatabaseHas('pickup_slots', ['id' => $slot->id, 'reserved_count' => 0]);
        $this->assertDatabaseHas('order_status_history', [
            'order_id' => $orderId,
            'from_status' => 'pending',
            'to_status' => 'rejected',
            'reason' => 'Kitchen is at capacity tonight',
            'changed_by' => $this->manager->id,
        ]);

        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($orderId, '/reject'), ['reason' => 'A second rejection must fail'])
            ->assertStatus(409);
        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($orderId, '/accept'), ['estimated_ready_at' => $this->readyAt()])
            ->assertStatus(409);
        $this->assertDatabaseHas('pickup_slots', ['id' => $slot->id, 'reserved_count' => 0]);
    }

    public function test_manager_cancel_after_acceptance_requires_reason_and_releases_capacity_once(): void
    {
        $slot = $this->slot('12:30');
        $orderId = $this->placeOrder($this->customer(), [$this->grillProduct], $slot);
        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($orderId, '/accept'), ['estimated_ready_at' => $this->readyAt()])
            ->assertOk();

        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($orderId, '/cancel'), [])
            ->assertUnprocessable();
        $this->assertSame('accepted', Order::findOrFail($orderId)->status);

        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($orderId, '/cancel'), ['reason' => 'Customer requested cancellation'])
            ->assertOk()
            ->assertJsonPath('data.status', 'cancelled');

        $order = Order::findOrFail($orderId);
        $this->assertNotNull($order->capacity_released_at_utc);
        $this->assertDatabaseHas('pickup_slots', ['id' => $slot->id, 'reserved_count' => 0]);
        $this->assertDatabaseHas('order_status_history', [
            'order_id' => $orderId,
            'from_status' => 'accepted',
            'to_status' => 'cancelled',
            'reason' => 'Customer requested cancellation',
            'changed_by' => $this->manager->id,
        ]);

        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($orderId, '/cancel'), ['reason' => 'A second cancellation must fail'])
            ->assertStatus(409);
        $this->assertDatabaseHas('pickup_slots', ['id' => $slot->id, 'reserved_count' => 0]);
    }

    public function test_customer_cancellation_records_actor_and_releases_capacity_once(): void
    {
        $slot = $this->slot('13:00');
        $customer = $this->customer();
        $orderId = $this->placeOrder($customer, [$this->grillProduct], $slot);

        $response = $this->actingAs($customer)
            ->postJson("/api/orders/{$orderId}/cancel")
            ->assertOk()
            ->assertJsonPath('data.status', 'cancelled');
        $this->assertNotNull($response->json('data.capacity_released_at_utc'));

        $this->assertDatabaseHas('pickup_slots', ['id' => $slot->id, 'reserved_count' => 0]);
        $this->assertDatabaseHas('order_status_history', [
            'order_id' => $orderId,
            'from_status' => 'pending',
            'to_status' => 'cancelled',
            'changed_by' => $customer->id,
        ]);

        $this->actingAs($customer)->postJson("/api/orders/{$orderId}/cancel")->assertStatus(409);
        $this->assertDatabaseHas('pickup_slots', ['id' => $slot->id, 'reserved_count' => 0]);
    }

    public function test_kitchen_station_workflow_records_items_actors_packaging_and_ready_rules(): void
    {
        $orderId = $this->placeOrder($this->customer(), [$this->grillProduct, $this->drinkProduct]);
        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($orderId, '/accept'), ['estimated_ready_at' => $this->readyAt()])
            ->assertOk();

        $this->actingAs($this->kitchenGrill)
            ->getJson("/api/kitchen/branches/{$this->branch->id}/orders")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonCount(1, 'data.0.items')
            ->assertJsonPath('data.0.items.0.station_id', $this->grill->id)
            ->assertJsonPath('data.0.preparation.viewer_station_id', $this->grill->id)
            ->assertJsonPath('data.0.preparation.items_total', 2)
            ->assertJsonPath('data.0.preparation.items_completed', 0);

        $order = Order::findOrFail($orderId);
        $grillItem = $order->items()->where('station_id', $this->grill->id)->firstOrFail();
        $drinkItem = $order->items()->where('station_id', $this->drinks->id)->firstOrFail();

        $this->actingAs($this->kitchenGrill)
            ->patchJson($this->kitchenUrl($orderId, "/items/{$drinkItem->id}"), ['status' => 'in_progress'])
            ->assertNotFound();
        $this->actingAs($this->kitchenGrill)
            ->getJson($this->kitchenUrl($orderId))
            ->assertOk()
            ->assertJsonCount(1, 'data.items');

        $this->actingAs($this->kitchenGrill)
            ->postJson($this->kitchenUrl($orderId, '/start'))
            ->assertOk()
            ->assertJsonPath('data.status', 'preparing');
        $this->assertNotNull(Order::findOrFail($orderId)->preparation_started_at_utc);

        $this->actingAs($this->kitchenGrill)
            ->patchJson($this->kitchenUrl($orderId, "/items/{$grillItem->id}"), ['status' => 'in_progress'])
            ->assertOk()
            ->assertJsonPath('data.items.0.preparation_status', 'in_progress');
        $this->actingAs($this->kitchenGrill)
            ->patchJson($this->kitchenUrl($orderId, "/items/{$grillItem->id}"), ['status' => 'in_progress'])
            ->assertStatus(409);
        $this->actingAs($this->kitchenGrill)
            ->patchJson($this->kitchenUrl($orderId, "/items/{$grillItem->id}"), ['status' => 'completed'])
            ->assertOk()
            ->assertJsonPath('data.items.0.preparation_status', 'completed')
            ->assertJsonPath('data.items.0.completed_by.id', $this->kitchenGrill->id);

        $grillItem->refresh();
        $this->assertNotNull($grillItem->preparation_started_at_utc);
        $this->assertNotNull($grillItem->preparation_completed_at_utc);
        $this->assertSame($this->kitchenGrill->id, $grillItem->completed_by);
        $this->assertSame(2, $grillItem->preparationEvents()->count());

        $this->actingAs($this->kitchenGrill)
            ->postJson($this->kitchenUrl($orderId, '/packaging'))
            ->assertStatus(409);
        $this->actingAs($this->kitchenGrill)
            ->postJson($this->kitchenUrl($orderId, '/ready'))
            ->assertStatus(409);

        $this->actingAs($this->kitchenDrinks)
            ->getJson($this->kitchenUrl($orderId))
            ->assertOk()
            ->assertJsonCount(1, 'data.items')
            ->assertJsonPath('data.items.0.station_id', $this->drinks->id);
        $this->actingAs($this->kitchenDrinks)
            ->patchJson($this->kitchenUrl($orderId, "/items/{$drinkItem->id}"), ['status' => 'in_progress'])
            ->assertOk();
        $this->actingAs($this->kitchenDrinks)
            ->patchJson($this->kitchenUrl($orderId, "/items/{$drinkItem->id}"), ['status' => 'completed'])
            ->assertOk();

        $this->actingAs($this->kitchenDrinks)
            ->postJson($this->kitchenUrl($orderId, '/packaging'))
            ->assertOk()
            ->assertJsonPath('data.preparation.packaging_confirmed', true)
            ->assertJsonPath('data.packaging_confirmed_by.id', $this->kitchenDrinks->id);
        $this->actingAs($this->kitchenGrill)
            ->postJson($this->kitchenUrl($orderId, '/ready'))
            ->assertOk()
            ->assertJsonPath('data.status', 'ready')
            ->assertJsonPath('data.preparation.all_items_completed', true);

        $this->assertDatabaseHas('order_status_history', [
            'order_id' => $orderId,
            'from_status' => 'preparing',
            'to_status' => 'ready',
            'changed_by' => $this->kitchenGrill->id,
        ]);
        $this->actingAs($this->kitchenGrill)
            ->patchJson($this->kitchenUrl($orderId, "/items/{$grillItem->id}"), ['status' => 'completed'])
            ->assertStatus(409);
        $this->actingAs($this->kitchenGrill)
            ->postJson($this->kitchenUrl($orderId, '/ready'))
            ->assertStatus(409);
    }

    public function test_kitchen_ready_is_blocked_until_every_item_and_packaging_is_complete(): void
    {
        $orderId = $this->placeOrder($this->customer(), [$this->grillProduct, $this->drinkProduct]);
        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($orderId, '/accept'), ['estimated_ready_at' => $this->readyAt()])
            ->assertOk();
        $this->actingAs($this->kitchenAll)->postJson($this->kitchenUrl($orderId, '/start'))->assertOk();

        $order = Order::findOrFail($orderId);
        foreach ($order->items()->get() as $item) {
            $this->actingAs($this->kitchenAll)
                ->patchJson($this->kitchenUrl($orderId, "/items/{$item->id}"), ['status' => 'in_progress'])
                ->assertOk();
        }

        $this->actingAs($this->kitchenAll)
            ->postJson($this->kitchenUrl($orderId, '/ready'))
            ->assertStatus(409);
        $this->actingAs($this->kitchenAll)
            ->postJson($this->kitchenUrl($orderId, '/packaging'))
            ->assertStatus(409);

        foreach ($order->items()->get() as $item) {
            $this->actingAs($this->kitchenAll)
                ->patchJson($this->kitchenUrl($orderId, "/items/{$item->id}"), ['status' => 'completed'])
                ->assertOk();
        }
        $this->actingAs($this->kitchenAll)
            ->postJson($this->kitchenUrl($orderId, '/ready'))
            ->assertStatus(409);
        $this->assertSame('preparing', Order::findOrFail($orderId)->status);

        $confirmedAt = $this->actingAs($this->kitchenAll)
            ->postJson($this->kitchenUrl($orderId, '/packaging'))
            ->assertOk()
            ->json('data.packaging_confirmed_at_utc');
        $this->actingAs($this->kitchenAll)
            ->postJson($this->kitchenUrl($orderId, '/packaging'))
            ->assertOk()
            ->assertJsonPath('data.packaging_confirmed_at_utc', $confirmedAt);
        $this->actingAs($this->kitchenAll)
            ->postJson($this->kitchenUrl($orderId, '/ready'))
            ->assertOk();
        $this->assertSame('ready', Order::findOrFail($orderId)->status);
    }

    public function test_authorization_is_scoped_to_manager_kitchen_and_pickup_roles_and_branch_station(): void
    {
        $orderId = $this->placeOrder($this->customer(), [$this->grillProduct]);
        $admin = $this->admin();
        $otherManager = User::factory()->create();
        StaffMembership::factory()->create([
            'user_id' => $otherManager->id,
            'branch_id' => $this->otherBranch->id,
            'role' => StaffMembership::ROLE_MANAGER,
        ]);
        $customer = $this->customer();

        foreach ([$this->kitchenGrill, $this->pickup, $customer] as $denied) {
            $this->actingAs($denied)
                ->getJson("/api/manage/branches/{$this->branch->id}/orders")
                ->assertNotFound();
        }
        $this->actingAs($otherManager)
            ->getJson("/api/manage/branches/{$this->branch->id}/orders")
            ->assertNotFound();
        $this->actingAs($this->manager)
            ->getJson("/api/kitchen/branches/{$this->branch->id}/orders")
            ->assertNotFound();
        $this->actingAs($this->pickup)
            ->getJson("/api/kitchen/branches/{$this->branch->id}/orders")
            ->assertNotFound();

        $this->actingAs($this->kitchenGrill)
            ->postJson($this->managerUrl($orderId, '/accept'), ['estimated_ready_at' => $this->readyAt()])
            ->assertNotFound();
        $this->actingAs($this->pickup)
            ->postJson($this->managerUrl($orderId, '/reject'), ['reason' => 'Pickup staff must not reject orders'])
            ->assertNotFound();
        $this->actingAs($this->manager)
            ->postJson($this->kitchenUrl($orderId, '/start'))
            ->assertNotFound();

        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($orderId, '/accept'), ['estimated_ready_at' => $this->readyAt()])
            ->assertOk();
        $this->actingAs($this->kitchenDrinks)
            ->getJson($this->kitchenUrl($orderId))
            ->assertNotFound();
        $this->actingAs($this->kitchenGrill)
            ->getJson($this->kitchenUrl($orderId))
            ->assertOk();

        $drinkOnlyOrder = $this->placeOrder($this->customer(), [$this->drinkProduct]);
        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($drinkOnlyOrder, '/accept'), ['estimated_ready_at' => $this->readyAt()])
            ->assertOk();
        $this->actingAs($this->kitchenGrill)
            ->getJson($this->kitchenUrl($drinkOnlyOrder))
            ->assertNotFound();
        $visibleIds = collect($this->actingAs($this->kitchenGrill)
            ->getJson("/api/kitchen/branches/{$this->branch->id}/orders")
            ->assertOk()
            ->json('data'))->pluck('id');
        $this->assertFalse($visibleIds->contains($drinkOnlyOrder));

        $this->actingAs($admin)
            ->getJson("/api/manage/branches/{$this->branch->id}/orders")
            ->assertOk();
        $this->actingAs($admin)
            ->getJson("/api/kitchen/branches/{$this->branch->id}/orders")
            ->assertOk();
    }

    public function test_invalid_transitions_leave_monotonic_history_and_deadline_expiry_never_marks_ready(): void
    {
        $orderId = $this->placeOrder($this->customer());
        $this->actingAs($this->kitchenGrill)
            ->postJson($this->kitchenUrl($orderId, '/start'))
            ->assertStatus(409);
        $this->actingAs($this->kitchenGrill)
            ->postJson($this->kitchenUrl($orderId, '/packaging'))
            ->assertStatus(409);
        $this->actingAs($this->kitchenGrill)
            ->postJson($this->kitchenUrl($orderId, '/ready'))
            ->assertStatus(409);

        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($orderId, '/accept'), ['estimated_ready_at' => $this->readyAt(10)])
            ->assertOk();
        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($orderId, '/accept'), ['estimated_ready_at' => $this->readyAt(20)])
            ->assertStatus(409);
        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($orderId, '/reject'), ['reason' => 'Rejection after acceptance is invalid'])
            ->assertStatus(409);

        $item = Order::findOrFail($orderId)->items()->firstOrFail();
        $this->actingAs($this->kitchenGrill)
            ->patchJson($this->kitchenUrl($orderId, "/items/{$item->id}"), ['status' => 'in_progress'])
            ->assertStatus(409);
        $this->actingAs($this->kitchenGrill)
            ->postJson($this->kitchenUrl($orderId, '/packaging'))
            ->assertStatus(409);

        $this->actingAs($this->kitchenGrill)
            ->postJson($this->kitchenUrl($orderId, '/start'))
            ->assertOk();
        $this->actingAs($this->kitchenGrill)
            ->postJson($this->kitchenUrl($orderId, '/start'))
            ->assertStatus(409);

        $versions = Order::findOrFail($orderId)->statusHistory()->pluck('version')->all();
        $this->assertSame([1, 2, 3], $versions);
        $this->assertSame(count($versions), count(array_unique($versions)));

        Carbon::setTestNow(now()->addMinutes(30));
        $expiredOrder = $this->actingAs($this->manager)
            ->getJson($this->managerUrl($orderId))
            ->assertOk()
            ->assertJsonPath('data.status', 'preparing');
        $this->assertNotNull($expiredOrder->json('data.estimated_ready_at_utc'));
        $this->assertSame('preparing', Order::findOrFail($orderId)->status);
        $this->assertDatabaseMissing('order_status_history', ['order_id' => $orderId, 'to_status' => 'ready']);
    }

    public function test_staff_membership_station_assignment_is_validated_and_profiled(): void
    {
        $target = User::factory()->create();
        $membershipUrl = "/api/staff/branches/{$this->branch->id}/memberships";

        $this->actingAs($this->manager)
            ->postJson($membershipUrl, [
                'user_id' => $target->id,
                'role' => StaffMembership::ROLE_KITCHEN,
                'station_id' => Station::factory()->create(['branch_id' => $this->otherBranch->id])->id,
            ])
            ->assertUnprocessable();
        $this->actingAs($this->manager)
            ->postJson($membershipUrl, [
                'user_id' => $target->id,
                'role' => StaffMembership::ROLE_PICKUP,
                'station_id' => $this->grill->id,
            ])
            ->assertUnprocessable();

        $created = $this->actingAs($this->manager)
            ->postJson($membershipUrl, [
                'user_id' => $target->id,
                'role' => StaffMembership::ROLE_KITCHEN,
                'station_id' => $this->grill->id,
            ])
            ->assertCreated()
            ->assertJsonPath('data.station_id', $this->grill->id)
            ->assertJsonPath('data.station.name', 'Grill');

        $this->actingAs($target)
            ->getJson('/api/auth/me')
            ->assertOk()
            ->assertJsonPath('data.memberships.0.station_id', $this->grill->id)
            ->assertJsonPath('data.memberships.0.station_name', 'Grill');

        $this->actingAs($this->manager)
            ->patchJson($membershipUrl.'/'.$created->json('data.id'), ['role' => StaffMembership::ROLE_PICKUP])
            ->assertOk()
            ->assertJsonPath('data.role', StaffMembership::ROLE_PICKUP)
            ->assertJsonPath('data.station_id', null);
        $this->assertNull(StaffMembership::findOrFail($created->json('data.id'))->station_id);
    }

    public function test_manager_list_puts_new_orders_first_then_active_by_deadline_then_finished(): void
    {
        $customer = $this->customer();
        $ids = [];
        foreach ([
            'completed_old' => [Order::STATUS_COMPLETED, -300, 10],
            'pending_new' => [Order::STATUS_PENDING, -5, null],
            'ready_late' => [Order::STATUS_READY, -60, -10],
            'cancelled_new' => [Order::STATUS_CANCELLED, -2, 20],
            'accepted_later' => [Order::STATUS_ACCEPTED, -3, 40],
            'pending_old' => [Order::STATUS_PENDING, -20, null],
            'preparing_soon' => [Order::STATUS_PREPARING, -30, 5],
            'accepted_no_deadline' => [Order::STATUS_ACCEPTED, -1, null],
            'rejected_mid' => [Order::STATUS_REJECTED, -100, null],
        ] as $name => [$status, $placedMinutes, $readyMinutes]) {
            $id = $this->placeOrder($customer);
            Order::whereKey($id)->update([
                'status' => $status,
                'created_at' => now()->addMinutes($placedMinutes),
                'estimated_ready_at_utc' => $readyMinutes === null ? null : now()->addMinutes($readyMinutes)->utc(),
            ]);
            $ids[$name] = $id;
        }

        $listed = $this->actingAs($this->manager)
            ->getJson("/api/manage/branches/{$this->branch->id}/orders")
            ->assertOk()
            ->json('data.*.id');

        $this->assertSame([
            $ids['pending_old'],
            $ids['pending_new'],
            $ids['ready_late'],
            $ids['preparing_soon'],
            $ids['accepted_later'],
            $ids['accepted_no_deadline'],
            $ids['cancelled_new'],
            $ids['rejected_mid'],
            $ids['completed_old'],
        ], $listed);
    }

    public function test_api_not_found_answers_are_generic_and_never_name_a_model(): void
    {
        $orderId = $this->placeOrder($this->customer());
        $stranger = $this->customer();

        $missing = $this->actingAs($stranger)->getJson('/api/orders/999999')->assertNotFound();
        $someoneElses = $this->actingAs($stranger)->getJson("/api/orders/{$orderId}")->assertNotFound();
        $this->assertSame(['message' => 'Not found.'], $missing->json());
        $this->assertSame($missing->json(), $someoneElses->json());

        $this->actingAs($this->manager)->getJson($this->managerUrl(999999))
            ->assertNotFound()
            ->assertExactJson(['message' => 'Not found.']);
        $this->getJson('/api/no-such-endpoint')->assertNotFound()->assertExactJson(['message' => 'Not found.']);
    }

    public function test_kitchen_finishes_a_pending_item_in_one_step_and_packs_and_readies_together(): void
    {
        $orderId = $this->placeOrder($this->customer(), [$this->grillProduct, $this->drinkProduct]);
        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($orderId, '/accept'), ['estimated_ready_at' => $this->readyAt()])
            ->assertOk();
        $this->actingAs($this->kitchenAll)->postJson($this->kitchenUrl($orderId, '/start'))->assertOk();

        $items = Order::findOrFail($orderId)->items()->get();
        foreach ($items as $item) {
            $this->actingAs($this->kitchenAll)
                ->patchJson($this->kitchenUrl($orderId, "/items/{$item->id}"), ['status' => 'completed'])
                ->assertOk();
        }
        $first = $items->first()->fresh();
        $this->assertSame('completed', $first->preparation_status);
        $this->assertNotNull($first->preparation_started_at_utc);
        $this->assertSame($this->kitchenAll->id, $first->completed_by);
        $this->assertDatabaseHas('order_item_preparation_events', ['order_item_id' => $first->id, 'from_status' => 'pending', 'to_status' => 'completed']);

        $this->actingAs($this->kitchenAll)
            ->patchJson($this->kitchenUrl($orderId, "/items/{$first->id}"), ['status' => 'completed'])
            ->assertStatus(409);

        // Without the flag, ready still needs packaging first.
        $this->actingAs($this->kitchenAll)->postJson($this->kitchenUrl($orderId, '/ready'))->assertStatus(409);

        // The kitchen screen loads every active ticket on one page.
        $this->actingAs($this->kitchenAll)
            ->getJson("/api/kitchen/branches/{$this->branch->id}/orders?per_page=100")
            ->assertOk()
            ->assertJsonPath('data.0.id', $orderId)
            ->assertJsonPath('meta.counts.preparing', 1);
        $this->actingAs($this->kitchenAll)
            ->getJson("/api/kitchen/branches/{$this->branch->id}/orders?per_page=101")
            ->assertUnprocessable();

        $this->actingAs($this->kitchenAll)
            ->postJson($this->kitchenUrl($orderId, '/ready'), ['confirm_packaging' => true])
            ->assertOk()
            ->assertJsonPath('data.status', 'ready')
            ->assertJsonPath('data.packaging_confirmed_by.id', $this->kitchenAll->id);
    }

    public function test_packed_and_ready_still_needs_every_item_completed(): void
    {
        $orderId = $this->placeOrder($this->customer(), [$this->grillProduct, $this->drinkProduct]);
        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($orderId, '/accept'), ['estimated_ready_at' => $this->readyAt()])
            ->assertOk();
        $this->actingAs($this->kitchenAll)->postJson($this->kitchenUrl($orderId, '/start'))->assertOk();

        $this->actingAs($this->kitchenAll)
            ->postJson($this->kitchenUrl($orderId, '/ready'), ['confirm_packaging' => true])
            ->assertStatus(409);
        $order = Order::findOrFail($orderId);
        $this->assertSame('preparing', $order->status);
        $this->assertNull($order->packaging_confirmed_at_utc);
    }

    public function test_manager_can_list_only_the_orders_finished_today(): void
    {
        $customer = $this->customer();
        $yesterday = $this->placeOrder($customer);
        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($yesterday, '/reject'), ['reason' => 'Closed early yesterday'])
            ->assertOk();
        // Rejected just before midnight in the branch's time zone (Belgrade, UTC+1 in November).
        OrderStatusHistory::where('order_id', $yesterday)->where('to_status', 'rejected')
            ->update(['changed_at_utc' => Carbon::parse('2026-11-18 23:59:00', 'Europe/Belgrade')->utc()]);

        $today = $this->placeOrder($customer);
        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($today, '/reject'), ['reason' => 'Out of ingredients today'])
            ->assertOk();
        $open = $this->placeOrder($customer);

        $this->actingAs($this->manager)
            ->getJson("/api/manage/branches/{$this->branch->id}/orders?finished=today&per_page=100")
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $today)
            ->assertJsonMissingPath('data.0.customer.email');
        $this->actingAs($this->manager)
            ->getJson("/api/manage/branches/{$this->branch->id}/orders?per_page=101")
            ->assertUnprocessable();
        $this->actingAs($this->manager)
            ->getJson("/api/manage/branches/{$this->branch->id}/orders?finished=week")
            ->assertUnprocessable();

        $this->assertSame('pending', Order::findOrFail($open)->status, 'an open order is never listed as finished');
    }
}
