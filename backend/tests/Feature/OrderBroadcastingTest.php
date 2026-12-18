<?php

namespace Tests\Feature;

use App\Events\OrderStateChanged;
use App\Models\Branch;
use App\Models\MenuCategory;
use App\Models\OpeningHour;
use App\Models\Order;
use App\Models\Product;
use App\Models\Restaurant;
use App\Models\StaffMembership;
use App\Models\Station;
use App\Models\User;
use App\Notifications\OrderAcceptedNotification;
use App\Notifications\OrderCancelledNotification;
use App\Notifications\OrderReadyNotification;
use App\Notifications\OrderRejectedNotification;
use Carbon\Carbon;
use Illuminate\Contracts\Broadcasting\Broadcaster;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Schema;
use Tests\TestCase;

class OrderBroadcastingTest extends TestCase
{
    use DatabaseMigrations;

    private Branch $branch;

    private Station $grill;

    private Station $drinks;

    private Product $grillProduct;

    private Product $drinkProduct;

    private User $manager;

    private User $kitchen;

    private User $customer;

    private int $sequence = 0;

    protected function setUp(): void
    {
        parent::setUp();

        // The shared test base fakes this event for ordinary workflow tests.
        // Restore the real dispatcher here because these tests verify the
        // post-commit event path itself.
        Event::swap($this->app->make('events'));

        Carbon::setTestNow(Carbon::parse('2026-11-19 10:00:00', 'Europe/Belgrade'));

        $restaurant = Restaurant::factory()->create(['status' => Restaurant::STATUS_APPROVED, 'approved_at' => now()]);
        $this->branch = Branch::factory()->create([
            'restaurant_id' => $restaurant->id,
            'timezone' => 'Europe/Belgrade',
            'slot_interval_minutes' => 30,
        ]);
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

        $this->customer = User::factory()->create();
        $this->manager = $this->staff(StaffMembership::ROLE_MANAGER);
        $this->kitchen = $this->staff(StaffMembership::ROLE_KITCHEN, $this->grill);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function staff(string $role, ?Station $station = null): User
    {
        $user = User::factory()->create();
        StaffMembership::factory()->create([
            'user_id' => $user->id,
            'branch_id' => $this->branch->id,
            'role' => $role,
            'station_id' => $station?->id,
            'is_active' => true,
        ]);

        return $user;
    }

    private function orderPayload(): array
    {
        return [
            'branch_id' => $this->branch->id,
            'pickup_mode' => 'asap',
            'expected_total_cents' => 800,
            'lines' => [[
                'product_id' => $this->grillProduct->id,
                'choice_ids' => [],
                'quantity' => 1,
            ]],
        ];
    }

    private function placeOrder(): int
    {
        $response = $this->actingAs($this->customer)
            ->withHeader('Idempotency-Key', 'broadcast-order-'.(++$this->sequence))
            ->postJson('/api/orders', $this->orderPayload());

        $response->assertCreated();

        return $response->json('data.id');
    }

    private function prepareReadyOrder(): int
    {
        $orderId = $this->placeOrder();
        $this->accept($orderId);
        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/start'))->assertOk();
        $itemId = Order::findOrFail($orderId)->items()->firstOrFail()->id;
        $this->actingAs($this->kitchen)->patchJson($this->kitchenUrl($orderId, "/items/{$itemId}"), ['status' => 'in_progress'])->assertOk();
        $this->actingAs($this->kitchen)->patchJson($this->kitchenUrl($orderId, "/items/{$itemId}"), ['status' => 'completed'])->assertOk();
        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/packaging'))->assertOk();

        return $orderId;
    }

    private function managerUrl(int $orderId, string $suffix = ''): string
    {
        return "/api/manage/branches/{$this->branch->id}/orders/{$orderId}{$suffix}";
    }

    private function kitchenUrl(int $orderId, string $suffix = ''): string
    {
        return "/api/kitchen/branches/{$this->branch->id}/orders/{$orderId}{$suffix}";
    }

    private function accept(int $orderId): void
    {
        $this->actingAs($this->manager)
            ->postJson($this->managerUrl($orderId, '/accept'), [
                'estimated_ready_at' => now()->addMinutes(25)->utc()->toIso8601String(),
            ])
            ->assertOk();
    }

    private function readyAt(int $minutes = 40): string
    {
        return now()->addMinutes($minutes)->utc()->toIso8601String();
    }

    public function test_accept_start_deadline_and_ready_dispatch_one_event_each(): void
    {
        $orderId = $this->placeOrder();
        Event::fake([OrderStateChanged::class]);

        $this->accept($orderId);
        Event::assertDispatchedTimes(OrderStateChanged::class, 1);
        Event::assertDispatched(fn (OrderStateChanged $event) => $event->changeType === 'accepted' && $event->status === Order::STATUS_ACCEPTED);

        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/start'))->assertOk();
        Event::assertDispatchedTimes(OrderStateChanged::class, 2);

        $this->actingAs($this->manager)->patchJson($this->managerUrl($orderId, '/estimated-ready-at'), [
            'estimated_ready_at' => $this->readyAt(45),
            'reason' => 'Kitchen needs ten more minutes.',
        ])->assertOk();
        Event::assertDispatchedTimes(OrderStateChanged::class, 3);
        Event::assertDispatched(fn (OrderStateChanged $event) => $event->changeType === 'deadline_changed');

        $itemId = Order::findOrFail($orderId)->items()->firstOrFail()->id;
        $this->actingAs($this->kitchen)->patchJson($this->kitchenUrl($orderId, "/items/{$itemId}"), ['status' => 'in_progress'])->assertOk();
        Event::assertDispatchedTimes(OrderStateChanged::class, 4);
        Event::assertDispatched(fn (OrderStateChanged $event) => $event->changeType === 'item_updated');

        $this->actingAs($this->kitchen)->patchJson($this->kitchenUrl($orderId, "/items/{$itemId}"), ['status' => 'completed'])->assertOk();
        Event::assertDispatchedTimes(OrderStateChanged::class, 5);

        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/packaging'))->assertOk();
        Event::assertDispatchedTimes(OrderStateChanged::class, 6);
        Event::assertDispatched(fn (OrderStateChanged $event) => $event->changeType === 'packaging_confirmed');

        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/ready'))->assertOk();
        Event::assertDispatchedTimes(OrderStateChanged::class, 7);
        Event::assertDispatched(fn (OrderStateChanged $event) => $event->changeType === 'ready' && $event->status === Order::STATUS_READY);

        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/ready'))->assertStatus(409);
        Event::assertDispatchedTimes(OrderStateChanged::class, 7);
    }

    public function test_event_lists_each_station_once_in_item_order_without_distinct(): void
    {
        $secondDrink = Product::factory()->create([
            'branch_id' => $this->branch->id,
            'menu_category_id' => $this->drinkProduct->menu_category_id,
            'station_id' => $this->drinks->id,
            'price_cents' => 200,
            'is_available' => true,
        ]);
        $line = fn (Product $product) => ['product_id' => $product->id, 'choice_ids' => [], 'quantity' => 1];
        $orderId = $this->actingAs($this->customer)->withHeader('Idempotency-Key', 'broadcast-stations')
            ->postJson('/api/orders', [
                'branch_id' => $this->branch->id,
                'pickup_mode' => 'asap',
                'expected_total_cents' => 1300,
                'lines' => [$line($this->drinkProduct), $line($this->grillProduct), $line($secondDrink)],
            ])->assertCreated()->json('data.id');
        Event::fake([OrderStateChanged::class]);
        DB::enableQueryLog();

        $this->accept($orderId);

        Event::assertDispatched(fn (OrderStateChanged $event) => $event->stationIds === [$this->drinks->id, $this->grill->id]);
        // TiDB refuses DISTINCT here, while MariaDB and SQLite accept it.
        $this->assertEmpty(preg_grep('/distinct.*order_items/i', array_column(DB::getQueryLog(), 'query')));
    }

    public function test_repeated_packaging_confirmation_does_not_publish_a_duplicate_event(): void
    {
        $orderId = $this->placeOrder();
        $this->accept($orderId);
        Event::fake([OrderStateChanged::class]);
        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/start'))->assertOk();
        $itemId = Order::findOrFail($orderId)->items()->firstOrFail()->id;
        $this->actingAs($this->kitchen)->patchJson($this->kitchenUrl($orderId, "/items/{$itemId}"), ['status' => 'in_progress'])->assertOk();
        $this->actingAs($this->kitchen)->patchJson($this->kitchenUrl($orderId, "/items/{$itemId}"), ['status' => 'completed'])->assertOk();
        Event::fake([OrderStateChanged::class]);
        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/packaging'))->assertOk();
        Event::assertDispatchedTimes(OrderStateChanged::class, 1);
        Event::assertDispatched(fn (OrderStateChanged $event) => $event->changeType === 'packaging_confirmed');

        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/packaging'))->assertOk();
        Event::assertDispatchedTimes(OrderStateChanged::class, 1);
    }

    public function test_rejection_and_cancellation_dispatch_one_event_each(): void
    {
        $rejected = $this->placeOrder();
        Event::fake([OrderStateChanged::class]);
        $this->actingAs($this->manager)->postJson($this->managerUrl($rejected, '/reject'), [
            'reason' => 'The kitchen is closed for this slot.',
        ])->assertOk();
        Event::assertDispatchedTimes(OrderStateChanged::class, 1);
        Event::assertDispatched(fn (OrderStateChanged $event) => $event->changeType === 'rejected' && $event->status === Order::STATUS_REJECTED);

        $cancelled = $this->placeOrder();
        Event::fake([OrderStateChanged::class]);
        $this->actingAs($this->customer)->postJson("/api/orders/{$cancelled}/cancel")->assertOk();
        Event::assertDispatchedTimes(OrderStateChanged::class, 1);
        Event::assertDispatched(fn (OrderStateChanged $event) => $event->changeType === 'cancelled' && $event->status === Order::STATUS_CANCELLED);

        $managerCancelled = $this->placeOrder();
        $this->accept($managerCancelled);
        Event::fake([OrderStateChanged::class]);
        $this->actingAs($this->manager)->postJson($this->managerUrl($managerCancelled, '/cancel'), [
            'reason' => 'The branch cannot fulfil this order.',
        ])->assertOk();
        Event::assertDispatchedTimes(OrderStateChanged::class, 1);
        Event::assertDispatched(fn (OrderStateChanged $event) => $event->changeType === 'cancelled' && $event->status === Order::STATUS_CANCELLED);
    }

    public function test_failed_and_conflicting_mutations_dispatch_no_event(): void
    {
        $orderId = $this->placeOrder();
        $this->accept($orderId);
        Event::fake([OrderStateChanged::class]);

        $this->actingAs($this->manager)->postJson($this->managerUrl($orderId, '/accept'), [
            'estimated_ready_at' => $this->readyAt(50),
        ])->assertStatus(409);

        $this->actingAs($this->manager)->patchJson($this->managerUrl($orderId, '/estimated-ready-at'), [
            'estimated_ready_at' => now()->subMinutes(5)->utc()->toIso8601String(),
            'reason' => 'This deadline is already in the past.',
        ])->assertStatus(422);

        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/ready'))->assertStatus(409);

        $itemId = Order::findOrFail($orderId)->items()->firstOrFail()->id;
        $this->actingAs($this->kitchen)->patchJson($this->kitchenUrl($orderId, "/items/{$itemId}"), ['status' => 'in_progress'])->assertStatus(409);
        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/packaging'))->assertStatus(409);

        Event::assertNotDispatched(OrderStateChanged::class);
    }

    public function test_event_is_dispatched_after_commit_with_persisted_state(): void
    {
        // This assertion exercises Laravel's event/transaction ordering, not
        // the network transport. Keep the boot-time Reverb broadcaster intact
        // for channel registration, but use the null transport for this test.
        config(['broadcasting.default' => 'null']);
        Broadcast::purge('null');

        $seen = [];
        Event::listen(OrderStateChanged::class, function (OrderStateChanged $event) use (&$seen) {
            $seen[] = [
                'transaction_level' => DB::transactionLevel(),
                'status' => Order::find($event->orderId)?->status,
                'version' => $event->statusVersion,
            ];
        });

        $orderId = $this->placeOrder();
        $this->accept($orderId);

        $this->assertSame([
            ['transaction_level' => 0, 'status' => Order::STATUS_PENDING, 'version' => 1],
            ['transaction_level' => 0, 'status' => Order::STATUS_ACCEPTED, 'version' => 2],
        ], $seen);
    }

    public function test_item_and_packaging_events_are_dispatched_after_commit(): void
    {
        config(['broadcasting.default' => 'null']);
        Broadcast::purge('null');

        $seen = [];
        Event::listen(OrderStateChanged::class, function (OrderStateChanged $event) use (&$seen) {
            $seen[] = [$event->changeType, DB::transactionLevel()];
        });

        $orderId = $this->placeOrder();
        $this->accept($orderId);
        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/start'))->assertOk();
        $itemId = Order::findOrFail($orderId)->items()->firstOrFail()->id;
        $this->actingAs($this->kitchen)->patchJson($this->kitchenUrl($orderId, "/items/{$itemId}"), ['status' => 'in_progress'])->assertOk();
        $this->actingAs($this->kitchen)->patchJson($this->kitchenUrl($orderId, "/items/{$itemId}"), ['status' => 'completed'])->assertOk();
        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/packaging'))->assertOk();

        $this->assertSame([
            ['placed', 0],
            ['accepted', 0],
            ['preparation_started', 0],
            ['item_updated', 0],
            ['item_updated', 0],
            ['packaging_confirmed', 0],
        ], $seen);
    }

    public function test_payload_contains_no_customer_or_payment_data_and_targets_only_relevant_channels(): void
    {
        $response = $this->actingAs($this->customer)
            ->withHeader('Idempotency-Key', 'broadcast-two-stations')
            ->postJson('/api/orders', [
                'branch_id' => $this->branch->id,
                'pickup_mode' => 'asap',
                'expected_total_cents' => 1100,
                'lines' => [
                    ['product_id' => $this->grillProduct->id, 'choice_ids' => [], 'quantity' => 1],
                    ['product_id' => $this->drinkProduct->id, 'choice_ids' => [], 'quantity' => 1],
                ],
            ]);
        $response->assertCreated();
        $orderId = $response->json('data.id');

        Event::fake([OrderStateChanged::class]);
        $this->accept($orderId);

        Event::assertDispatched(function (OrderStateChanged $event) use ($orderId) {
            $payload = $event->broadcastWith();
            $this->assertSame([
                'order_id',
                'branch_id',
                'status',
                'status_version',
                'estimated_ready_at_utc',
                'change_type',
                'occurred_at_utc',
            ], array_keys($payload));
            $this->assertSame($orderId, $payload['order_id']);
            $this->assertStringNotContainsString('customer', json_encode($payload, JSON_THROW_ON_ERROR));
            $this->assertStringNotContainsString('@', json_encode($payload, JSON_THROW_ON_ERROR));
            $this->assertStringNotContainsString('payment', json_encode($payload, JSON_THROW_ON_ERROR));

            $channels = array_map(fn ($channel) => $channel->name, $event->broadcastOn());
            $this->assertContains("private-orders.{$orderId}", $channels);
            $this->assertContains("private-branches.{$this->branch->id}.orders", $channels);
            $this->assertContains("private-branches.{$this->branch->id}.kitchen", $channels);
            $this->assertContains("private-stations.{$this->grill->id}", $channels);
            $this->assertContains("private-stations.{$this->drinks->id}", $channels);
            $this->assertCount(5, $channels);

            return true;
        });
    }

    public function test_broadcast_failure_does_not_fail_an_already_persisted_mutation(): void
    {
        Broadcast::extend('exploding', fn () => new class implements Broadcaster
        {
            public function auth($request) {}

            public function validAuthenticationResponse($request, $result) {}

            public function broadcast(array $channels, $event, array $payload = [])
            {
                throw new \RuntimeException('The realtime transport is unavailable.');
            }
        });
        config(['broadcasting.default' => 'exploding']);
        Broadcast::purge('exploding');

        $orderId = $this->placeOrder();
        $this->accept($orderId);

        $this->assertDatabaseHas('orders', ['id' => $orderId, 'status' => Order::STATUS_ACCEPTED]);
    }

    public function test_ready_and_changed_deadline_create_private_customer_notifications(): void
    {
        $orderId = $this->placeOrder();
        $this->accept($orderId);

        $this->actingAs($this->manager)->patchJson($this->managerUrl($orderId, '/estimated-ready-at'), [
            'estimated_ready_at' => $this->readyAt(45),
            'reason' => 'Kitchen needs ten more minutes.',
        ])->assertOk();

        $this->assertDatabaseHas('notifications', [
            'notifiable_id' => $this->customer->id,
            'type' => 'App\\Notifications\\OrderAcceptedNotification',
        ]);
        $this->assertDatabaseHas('notifications', [
            'notifiable_id' => $this->customer->id,
            'type' => 'App\\Notifications\\OrderDeadlineChangedNotification',
        ]);
        $this->assertDatabaseCount('notifications', 2);

        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/start'))->assertOk();
        $itemId = Order::findOrFail($orderId)->items()->firstOrFail()->id;
        $this->actingAs($this->kitchen)->patchJson($this->kitchenUrl($orderId, "/items/{$itemId}"), ['status' => 'in_progress'])->assertOk();
        $this->actingAs($this->kitchen)->patchJson($this->kitchenUrl($orderId, "/items/{$itemId}"), ['status' => 'completed'])->assertOk();
        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/packaging'))->assertOk();
        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/ready'))->assertOk();

        $this->assertDatabaseHas('notifications', [
            'notifiable_id' => $this->customer->id,
            'type' => 'App\\Notifications\\OrderReadyNotification',
        ]);
        $this->assertDatabaseCount('notifications', 3);
    }

    public function test_notification_storage_failure_does_not_fail_an_already_committed_ready_mutation(): void
    {
        $orderId = $this->prepareReadyOrder();
        config(['broadcasting.default' => 'null']);
        Broadcast::purge('null');
        Log::spy();
        Schema::dropIfExists('notifications');

        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/ready'))
            ->assertOk()
            ->assertJsonPath('data.status', Order::STATUS_READY);

        $stored = Order::findOrFail($orderId);
        $this->assertSame(Order::STATUS_READY, $stored->status);
        $this->assertSame(1, $stored->statusHistory()->where('to_status', Order::STATUS_READY)->count());
        Log::shouldHaveReceived('warning')->withArgs(
            fn (string $message, array $context = []) => $message === 'Order notification delivery failed.'
                && ($context['order_id'] ?? null) === $orderId
                && ($context['change_type'] ?? null) === 'ready'
        );

        // A client that retries after the failed notification gets a normal
        // conflict response and never performs the transition a second time.
        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/ready'))->assertStatus(409);
        $this->assertSame(1, $stored->statusHistory()->where('to_status', Order::STATUS_READY)->count());
    }

    public function test_notification_storage_failure_does_not_fail_an_already_committed_deadline_change(): void
    {
        $orderId = $this->placeOrder();
        $this->accept($orderId);
        config(['broadcasting.default' => 'null']);
        Broadcast::purge('null');
        Log::spy();
        Schema::dropIfExists('notifications');
        $newReadyAt = $this->readyAt(45);

        $this->actingAs($this->manager)->patchJson($this->managerUrl($orderId, '/estimated-ready-at'), [
            'estimated_ready_at' => $newReadyAt,
            'reason' => 'Kitchen needs ten more minutes.',
        ])->assertOk()->assertJsonPath('data.estimated_ready_at_utc', Carbon::parse($newReadyAt)->toIso8601String());

        $stored = Order::findOrFail($orderId);
        $this->assertTrue($stored->estimated_ready_at_utc->equalTo(Carbon::parse($newReadyAt)));
        $this->assertSame(1, $stored->readyTimeHistory()->count());
        Log::shouldHaveReceived('warning')->withArgs(
            fn (string $message, array $context = []) => $message === 'Order notification delivery failed.'
                && ($context['order_id'] ?? null) === $orderId
                && ($context['change_type'] ?? null) === 'deadline_changed'
        );

        // The identical retry is rejected before any second change is written.
        $this->actingAs($this->manager)->patchJson($this->managerUrl($orderId, '/estimated-ready-at'), [
            'estimated_ready_at' => $newReadyAt,
            'reason' => 'Kitchen needs ten more minutes.',
        ])->assertStatus(422);
        $this->assertSame(1, $stored->readyTimeHistory()->count());
    }

    public function test_order_placement_and_identical_retry_remain_idempotent_while_notifications_are_unavailable(): void
    {
        Schema::dropIfExists('notifications');
        $key = 'notification-outage-order-key';

        $first = $this->actingAs($this->customer)
            ->withHeader('Idempotency-Key', $key)
            ->postJson('/api/orders', $this->orderPayload());
        $first->assertCreated();

        $second = $this->actingAs($this->customer)
            ->withHeader('Idempotency-Key', $key)
            ->postJson('/api/orders', $this->orderPayload());
        $second->assertOk()->assertJsonPath('idempotent', true)->assertJsonPath('data.id', $first->json('data.id'));

        $this->assertSame(1, Order::count());
        $this->assertDatabaseCount('idempotency_keys', 1);
    }

    public function test_notification_api_is_private_and_marks_only_owned_notifications_read(): void
    {
        $orderId = $this->placeOrder();
        $this->accept($orderId);
        $this->actingAs($this->manager)->patchJson($this->managerUrl($orderId, '/estimated-ready-at'), [
            'estimated_ready_at' => $this->readyAt(45),
            'reason' => 'Kitchen needs ten more minutes.',
        ])->assertOk();
        $notification = $this->customer->notifications()->where('type', 'App\\Notifications\\OrderDeadlineChangedNotification')->firstOrFail();
        $other = User::factory()->create();

        $this->actingAs($other)->getJson('/api/notifications')->assertOk()->assertJsonPath('meta.total', 0);
        $this->actingAs($other)->patchJson("/api/notifications/{$notification->id}/read")->assertNotFound();
        // Accepted and deadline changed.
        $this->actingAs($this->customer)->getJson('/api/notifications')->assertOk()->assertJsonPath('meta.unread_count', 2);
        $this->actingAs($this->customer)->patchJson("/api/notifications/{$notification->id}/read")->assertOk()->assertJsonPath('data.read_at', fn ($value) => is_string($value));
        $this->actingAs($this->customer)->getJson('/api/notifications/unread-count')->assertOk()->assertJsonPath('data.unread_count', 1);
    }

    public function test_failed_and_unchanged_deadline_mutations_do_not_create_notifications(): void
    {
        $orderId = $this->placeOrder();
        $this->accept($orderId);
        $this->customer->notifications()->delete();
        $this->actingAs($this->manager)->patchJson($this->managerUrl($orderId, '/estimated-ready-at'), [
            'estimated_ready_at' => now()->addMinutes(25)->utc()->toIso8601String(),
            'reason' => 'This is the same deadline.',
        ])->assertStatus(422);
        $this->assertDatabaseCount('notifications', 0);

        $this->actingAs($this->manager)->patchJson($this->managerUrl($orderId, '/estimated-ready-at'), [
            'estimated_ready_at' => now()->subMinutes(5)->utc()->toIso8601String(),
            'reason' => 'This deadline is in the past.',
        ])->assertStatus(422);
        $this->assertDatabaseCount('notifications', 0);
    }

    public function test_placing_an_order_publishes_one_placed_event_for_staff_screens(): void
    {
        Event::fake([OrderStateChanged::class]);

        $orderId = $this->placeOrder();

        Event::assertDispatchedTimes(OrderStateChanged::class, 1);
        Event::assertDispatched(function (OrderStateChanged $event) use ($orderId): bool {
            $payload = $event->broadcastWith();
            $channels = array_map(fn ($channel) => $channel->name, $event->broadcastOn());

            return $payload['change_type'] === 'placed'
                && $payload['order_id'] === $orderId
                && $payload['status'] === Order::STATUS_PENDING
                && $payload['status_version'] === 1
                && in_array("private-branches.{$this->branch->id}.orders", $channels, true)
                && in_array("private-orders.{$orderId}", $channels, true);
        });

        // Replaying the same request returns the saved order and publishes nothing new.
        $this->actingAs($this->customer)
            ->withHeader('Idempotency-Key', 'broadcast-order-'.$this->sequence)
            ->postJson('/api/orders', $this->orderPayload())
            ->assertOk()
            ->assertJsonPath('idempotent', true);
        Event::assertDispatchedTimes(OrderStateChanged::class, 1);
    }

    public function test_a_refused_order_publishes_no_placed_event(): void
    {
        Event::fake([OrderStateChanged::class]);

        $this->actingAs($this->customer)
            ->withHeader('Idempotency-Key', 'broadcast-price-changed')
            ->postJson('/api/orders', ['expected_total_cents' => 1] + $this->orderPayload())
            ->assertStatus(409);

        Event::assertNotDispatched(OrderStateChanged::class);
    }

    public function test_taking_payment_at_pickup_publishes_one_live_update(): void
    {
        $orderId = $this->prepareReadyOrder();
        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/ready'))->assertOk();
        $pickup = $this->staff(StaffMembership::ROLE_PICKUP);
        Event::fake([OrderStateChanged::class]);

        $url = "/api/pickup/branches/{$this->branch->id}/orders/{$orderId}/payment";
        $this->actingAs($pickup)->postJson($url)->assertOk()->assertJsonPath('data.payment.status', 'paid');

        Event::assertDispatchedTimes(OrderStateChanged::class, 1);
        Event::assertDispatched(fn (OrderStateChanged $event) => $event->changeType === 'payment_recorded'
            && $event->orderId === $orderId
            && $event->status === Order::STATUS_READY
            && in_array("private-orders.{$orderId}", array_map(fn ($channel) => $channel->name, $event->broadcastOn()), true));

        // A repeated request changes nothing, so it publishes nothing.
        $this->actingAs($pickup)->postJson($url)->assertOk();
        Event::assertDispatchedTimes(OrderStateChanged::class, 1);
    }

    public function test_accepting_rejecting_and_cancelling_notify_the_customer_with_the_restaurant_name(): void
    {
        $restaurant = $this->branch->restaurant()->firstOrFail();
        $restaurant->update(['name' => 'Demo Pizzeria Ardhi']);
        $saved = fn (string $type) => $this->customer->notifications()->where('type', $type)->firstOrFail()->data;

        $accepted = $this->placeOrder();
        $this->assertSame(0, $this->customer->notifications()->count());
        $this->accept($accepted);
        $this->assertSame(1, $this->customer->notifications()->count());
        $data = $saved(OrderAcceptedNotification::class);
        $this->assertSame('order_accepted', $data['kind']);
        $this->assertSame("Order #{$accepted} from Demo Pizzeria Ardhi was accepted.", $data['message']);
        $this->assertSame('Demo Pizzeria Ardhi', $data['restaurant_name']);
        $this->assertSame("/orders/{$accepted}", $data['tracking_path']);

        $rejected = $this->placeOrder();
        $this->actingAs($this->manager)->postJson($this->managerUrl($rejected, '/reject'), [
            'reason' => 'The kitchen is closed for this slot.',
        ])->assertOk();
        $this->assertSame(2, $this->customer->notifications()->count());
        $data = $saved(OrderRejectedNotification::class);
        $this->assertSame('order_rejected', $data['kind']);
        $this->assertStringStartsWith("Order #{$rejected} from Demo Pizzeria Ardhi was rejected.", $data['message']);

        $this->actingAs($this->manager)->postJson($this->managerUrl($accepted, '/cancel'), [
            'reason' => 'The branch cannot fulfil this order.',
        ])->assertOk();
        $this->assertSame(3, $this->customer->notifications()->count());
        $data = $saved(OrderCancelledNotification::class);
        $this->assertSame('order_cancelled', $data['kind']);
        $this->assertSame($accepted, $data['order_id']);
        $this->assertStringStartsWith("Order #{$accepted} from Demo Pizzeria Ardhi was cancelled by the restaurant.", $data['message']);

        // A customer who cancels their own order is not told about it.
        $ownCancel = $this->placeOrder();
        $this->actingAs($this->customer)->postJson("/api/orders/{$ownCancel}/cancel")->assertOk();
        $this->assertSame(3, $this->customer->notifications()->count());
    }

    public function test_the_ready_notification_names_the_restaurant(): void
    {
        $this->branch->restaurant()->firstOrFail()->update(['name' => 'Demo Pizzeria Ardhi']);
        $orderId = $this->prepareReadyOrder();

        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/ready'))->assertOk();

        $ready = $this->customer->notifications()->where('type', OrderReadyNotification::class)->firstOrFail();
        $this->assertSame("Order #{$orderId} from Demo Pizzeria Ardhi is ready for pickup.", $ready->data['message']);
    }
}
