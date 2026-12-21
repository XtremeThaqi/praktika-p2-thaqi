<?php

namespace Tests\Feature;

use App\Events\OrderStateChanged;
use App\Models\Branch;
use App\Models\MenuCategory;
use App\Models\OpeningHour;
use App\Models\Order;
use App\Models\Payment;
use App\Models\PickupToken;
use App\Models\Product;
use App\Models\Restaurant;
use App\Models\StaffMembership;
use App\Models\Station;
use App\Models\User;
use App\Support\OrderPayload;
use App\Support\PickupTokenService;
use Carbon\Carbon;
use Illuminate\Contracts\Events\Dispatcher;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Foundation\Testing\DatabaseMigrations;
use Illuminate\Support\Facades\Broadcast;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Tests\TestCase;

class PickupHandoverTest extends TestCase
{
    use DatabaseMigrations;

    private Branch $branch;

    private Branch $otherBranch;

    private Product $product;

    private Station $station;

    private User $manager;

    private User $kitchen;

    private User $pickup;

    private User $otherPickup;

    private User $customer;

    private User $otherCustomer;

    private int $sequence = 0;

    private Dispatcher $realEvents;

    protected function setUp(): void
    {
        parent::setUp();
        $this->realEvents = $this->app->make('events');
        Event::fake([OrderStateChanged::class]);

        Carbon::setTestNow(Carbon::parse('2026-11-19 10:00:00', 'Europe/Belgrade'));

        $restaurant = Restaurant::factory()->create(['status' => Restaurant::STATUS_APPROVED, 'approved_at' => now()]);
        $this->branch = Branch::factory()->create([
            'restaurant_id' => $restaurant->id,
            'timezone' => 'Europe/Belgrade',
            'slot_interval_minutes' => 30,
            'advance_booking_days' => 2,
            'max_pickup_orders_per_slot' => 2,
        ]);
        $this->otherBranch = Branch::factory()->create(['restaurant_id' => $restaurant->id, 'timezone' => 'Europe/Belgrade']);
        OpeningHour::create(['branch_id' => $this->branch->id, 'weekday' => 4, 'opens_at' => '09:00', 'closes_at' => '17:00']);
        OpeningHour::create(['branch_id' => $this->otherBranch->id, 'weekday' => 4, 'opens_at' => '09:00', 'closes_at' => '17:00']);

        $category = MenuCategory::factory()->create(['branch_id' => $this->branch->id]);
        $this->station = Station::factory()->create(['branch_id' => $this->branch->id, 'name' => 'Grill']);
        $this->product = Product::factory()->create([
            'branch_id' => $this->branch->id,
            'menu_category_id' => $category->id,
            'station_id' => $this->station->id,
            'name' => 'Grilled plate',
            'price_cents' => 800,
            'is_available' => true,
        ]);

        $this->manager = $this->staffMember($this->branch, StaffMembership::ROLE_MANAGER);
        $this->kitchen = $this->staffMember($this->branch, StaffMembership::ROLE_KITCHEN);
        $this->pickup = $this->staffMember($this->branch, StaffMembership::ROLE_PICKUP);
        $this->otherPickup = $this->staffMember($this->otherBranch, StaffMembership::ROLE_PICKUP);
        $this->customer = User::factory()->create();
        $this->otherCustomer = User::factory()->create();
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

    private function placeOrder(User $customer, ?string $key = null): int
    {
        $response = $this->actingAs($customer)
            ->withHeader('Idempotency-Key', $key ?? 'pickup-order-'.(++$this->sequence))
            ->postJson('/api/orders', [
                'branch_id' => $this->branch->id,
                'pickup_mode' => 'asap',
                'expected_total_cents' => 800,
                'lines' => [[
                    'product_id' => $this->product->id,
                    'choice_ids' => [],
                    'quantity' => 1,
                ]],
            ]);

        $response->assertCreated();

        return $response->json('data.id');
    }

    private function managerUrl(int $orderId, string $suffix = ''): string
    {
        return "/api/manage/branches/{$this->branch->id}/orders/{$orderId}{$suffix}";
    }

    private function kitchenUrl(int $orderId, string $suffix = ''): string
    {
        return "/api/kitchen/branches/{$this->branch->id}/orders/{$orderId}{$suffix}";
    }

    private function pickupUrl(string $suffix = '', ?Branch $branch = null): string
    {
        return '/api/pickup/branches/'.($branch ?? $this->branch)->id.$suffix;
    }

    private function advanceToReady(int $orderId): void
    {
        $this->actingAs($this->manager)->postJson($this->managerUrl($orderId, '/accept'), [
            'estimated_ready_at' => now()->addMinutes(30)->utc()->toIso8601String(),
        ])->assertOk();

        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/start'))->assertOk();
        $itemId = Order::findOrFail($orderId)->items()->firstOrFail()->id;
        $this->actingAs($this->kitchen)->patchJson($this->kitchenUrl($orderId, "/items/{$itemId}"), ['status' => 'in_progress'])->assertOk();
        $this->actingAs($this->kitchen)->patchJson($this->kitchenUrl($orderId, "/items/{$itemId}"), ['status' => 'completed'])->assertOk();
        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/packaging'))->assertOk();
        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/ready'))->assertOk();
    }

    private function codeFor(int $orderId, ?User $customer = null): string
    {
        $response = $this->actingAs($customer ?? $this->customer)
            ->getJson("/api/orders/{$orderId}/pickup-code");

        $response->assertOk();

        return $response->json('data.code');
    }

    private function pay(int $orderId): void
    {
        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/payment"))
            ->assertOk()
            ->assertJsonPath('data.payment.status', Payment::STATUS_PAID);
    }

    private function handover(int $orderId, string $code): void
    {
        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), ['code' => $code])
            ->assertOk();
    }

    private function readyOrder(): array
    {
        $orderId = $this->placeOrder($this->customer);
        $this->advanceToReady($orderId);

        return [$orderId, $this->codeFor($orderId)];
    }

    public function test_new_order_gets_a_unique_secure_token_distinct_from_the_public_id(): void
    {
        $firstId = $this->placeOrder($this->customer);
        $secondId = $this->placeOrder($this->customer);

        $tokens = PickupToken::orderBy('id')->get();
        $service = app(PickupTokenService::class);
        $firstCode = $service->reveal($tokens[0]);
        $secondCode = $service->reveal($tokens[1]);

        $this->assertCount(2, $tokens);
        $this->assertSame(PickupTokenService::CODE_LENGTH, strlen($firstCode));
        $this->assertMatchesRegularExpression('/^[0-9A-HJKMNP-TV-Z]{24}$/', $firstCode);
        $this->assertNotSame($firstCode, $secondCode);
        $this->assertNotSame($firstCode, (string) $firstId);
        $this->assertNotSame($secondCode, (string) $secondId);
        $this->assertNotSame($tokens[0]->token_ciphertext, $firstCode);
        $this->assertSame(hash('sha256', $firstCode), $tokens[0]->token_hash);
        $this->assertStringNotContainsString($this->customer->email, $firstCode);
        $this->assertStringNotContainsString($this->customer->name, $firstCode);
    }

    public function test_idempotent_retry_returns_the_same_order_and_token(): void
    {
        $firstId = $this->placeOrder($this->customer, 'pickup-idempotent-001');
        $firstCode = $this->codeFor($firstId);

        $response = $this->actingAs($this->customer)
            ->withHeader('Idempotency-Key', 'pickup-idempotent-001')
            ->postJson('/api/orders', [
                'branch_id' => $this->branch->id,
                'pickup_mode' => 'asap',
                'expected_total_cents' => 800,
                'lines' => [['product_id' => $this->product->id, 'choice_ids' => [], 'quantity' => 1]],
            ]);

        $response->assertOk()->assertJsonPath('idempotent', true)->assertJsonPath('data.id', $firstId);
        $this->assertSame(1, Order::count());
        $this->assertSame(1, PickupToken::count());
        $this->assertSame($firstCode, $this->codeFor($firstId));
    }

    public function test_only_the_owning_customer_can_retrieve_the_pickup_code(): void
    {
        $orderId = $this->placeOrder($this->customer);

        $first = $this->actingAs($this->customer)
            ->getJson("/api/orders/{$orderId}/pickup-code")
            ->assertOk()
            ->assertJsonPath('data.available', true)
            ->assertJsonPath('data.used', false)
            ->assertJsonPath('data.order_id', $orderId)
            ->json('data.code');

        $this->assertIsString($first);
        $second = $this->actingAs($this->customer)
            ->getJson("/api/orders/{$orderId}/pickup-code")
            ->assertOk()
            ->json('data.code');
        $this->assertSame($first, $second);

        $this->actingAs($this->otherCustomer)->getJson("/api/orders/{$orderId}/pickup-code")->assertNotFound();
        $this->app['auth']->forgetGuards();
        $this->getJson("/api/orders/{$orderId}/pickup-code")->assertUnauthorized();
    }

    public function test_authorized_pickup_staff_can_verify_a_ready_order_without_consuming_it(): void
    {
        [$orderId, $code] = $this->readyOrder();
        $before = Order::with('statusHistory')->findOrFail($orderId);
        $versionBefore = $before->status_version;
        $historyBefore = $before->statusHistory->count();

        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl('/verify'), ['code' => $code])
            ->assertOk()
            ->assertJsonPath('data.id', $orderId)
            ->assertJsonPath('data.status', Order::STATUS_READY)
            ->assertJsonPath('data.payment.status', Payment::STATUS_UNPAID)
            ->assertJsonPath('data.customer.name', $this->customer->name)
            ->assertJsonMissingPath('data.customer.email');

        $order = Order::with('statusHistory')->findOrFail($orderId);
        $this->assertSame(Order::STATUS_READY, $order->status);
        $this->assertSame($versionBefore, $order->status_version);
        $this->assertSame($historyBefore, $order->statusHistory->count());
        $this->assertNull(PickupToken::where('order_id', $orderId)->firstOrFail()->used_at_utc);
        $this->assertDatabaseMissing('order_status_history', ['order_id' => $orderId, 'to_status' => Order::STATUS_COMPLETED]);
    }

    public function test_pickup_staff_from_another_branch_cannot_verify_the_code(): void
    {
        [$orderId, $code] = $this->readyOrder();

        $this->actingAs($this->otherPickup)
            ->postJson($this->pickupUrl('/verify', $this->otherBranch), ['code' => $code])
            ->assertNotFound()
            ->assertJsonPath('code', 'pickup_code_invalid');

        $this->actingAs($this->otherPickup)
            ->postJson($this->pickupUrl('/verify'), ['code' => $code])
            ->assertNotFound();

        $this->assertSame(Order::STATUS_READY, Order::findOrFail($orderId)->status);
        $this->assertNull(PickupToken::where('order_id', $orderId)->firstOrFail()->used_at_utc);
    }

    public function test_invalid_and_used_codes_are_rejected_safely(): void
    {
        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl('/verify'), ['code' => '000000000000000000000000'])
            ->assertNotFound()
            ->assertJsonPath('code', 'pickup_code_invalid');

        [$orderId, $code] = $this->readyOrder();
        $this->pay($orderId);
        $this->handover($orderId, $code);

        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl('/verify'), ['code' => $code])
            ->assertStatus(409)
            ->assertJsonPath('code', 'pickup_code_used');
    }

    public function test_authorized_pickup_staff_can_record_payment_once_without_changing_status(): void
    {
        [$orderId] = $this->readyOrder();
        $historyBefore = Order::findOrFail($orderId)->statusHistory()->count();

        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/payment"))
            ->assertOk()
            ->assertJsonPath('data.status', Order::STATUS_READY)
            ->assertJsonPath('data.payment.status', Payment::STATUS_PAID)
            ->assertJsonPath('data.payment.recorded_by.id', $this->pickup->id);

        $payment = Payment::where('order_id', $orderId)->firstOrFail();
        $this->assertNotNull($payment->paid_at_utc);
        $this->assertSame($this->pickup->id, $payment->recorded_by);
        $this->assertSame(Order::STATUS_READY, Order::findOrFail($orderId)->status);
        $this->assertSame($historyBefore, Order::findOrFail($orderId)->statusHistory()->count());

        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/payment"))
            ->assertOk()
            ->assertJsonPath('data.payment.status', Payment::STATUS_PAID);

        $this->assertDatabaseCount('payments', 1);
        $this->assertSame(1, Payment::where('order_id', $orderId)->count());
    }

    public function test_unauthorized_users_cannot_record_payment(): void
    {
        [$orderId] = $this->readyOrder();

        $this->actingAs($this->otherPickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/payment"))
            ->assertNotFound();
        $this->actingAs($this->manager)
            ->postJson($this->pickupUrl("/orders/{$orderId}/payment"))
            ->assertNotFound();
        $this->actingAs($this->customer)
            ->postJson($this->pickupUrl("/orders/{$orderId}/payment"))
            ->assertNotFound();

        $this->assertSame(Payment::STATUS_UNPAID, Payment::where('order_id', $orderId)->firstOrFail()->status);
    }

    public function test_unpaid_order_cannot_be_completed_and_token_stays_unused(): void
    {
        [$orderId, $code] = $this->readyOrder();
        Event::fake([OrderStateChanged::class]);

        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), ['code' => $code])
            ->assertStatus(409)
            ->assertJsonPath('message', 'Record payment before completing the handover.');

        $this->assertSame(Order::STATUS_READY, Order::findOrFail($orderId)->status);
        $this->assertNull(PickupToken::where('order_id', $orderId)->firstOrFail()->used_at_utc);
        $this->assertDatabaseMissing('order_status_history', ['order_id' => $orderId, 'to_status' => Order::STATUS_COMPLETED]);
        Event::assertNotDispatched(OrderStateChanged::class);
    }

    public function test_ready_paid_order_is_completed_once_and_consumes_the_token(): void
    {
        [$orderId, $code] = $this->readyOrder();
        $this->pay($orderId);
        Event::fake([OrderStateChanged::class]);

        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), ['code' => $code])
            ->assertOk()
            ->assertJsonPath('data.status', Order::STATUS_COMPLETED)
            ->assertJsonPath('data.completed_by.id', $this->pickup->id)
            ->assertJsonPath('data.payment.status', Payment::STATUS_PAID);

        $order = Order::with('statusHistory')->findOrFail($orderId);
        $token = PickupToken::where('order_id', $orderId)->firstOrFail();
        $this->assertSame(Order::STATUS_COMPLETED, $order->status);
        $this->assertNotNull($order->completed_at_utc);
        $this->assertSame($this->pickup->id, $order->completed_by);
        $this->assertNotNull($token->used_at_utc);
        $this->assertSame($this->pickup->id, $token->used_by);
        $this->assertSame(1, $order->statusHistory->where('to_status', Order::STATUS_COMPLETED)->count());
        $this->assertSame(5, $order->status_version);
        Event::assertDispatchedTimes(OrderStateChanged::class, 1);
        Event::assertDispatched(fn (OrderStateChanged $event) => $event->changeType === 'completed' && $event->status === Order::STATUS_COMPLETED);

        $this->actingAs($this->customer)
            ->getJson("/api/orders/{$orderId}/pickup-code")
            ->assertOk()
            ->assertJsonPath('data.available', false)
            ->assertJsonPath('data.used', true)
            ->assertJsonPath('data.code', null);
    }

    public function test_fresh_api_and_model_reads_return_persisted_status_deadline_snapshots_and_completion(): void
    {
        $orderId = $this->placeOrder($this->customer);
        $this->actingAs($this->manager)->postJson($this->managerUrl($orderId, '/accept'), [
            'estimated_ready_at' => now()->addMinutes(20)->utc()->toIso8601String(),
        ])->assertOk();

        $changedReadyAt = now()->addMinutes(50)->utc()->toIso8601String();
        $this->actingAs($this->manager)->patchJson($this->managerUrl($orderId, '/estimated-ready-at'), [
            'estimated_ready_at' => $changedReadyAt,
            'reason' => 'Oven maintenance',
        ])->assertOk();

        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/start'))->assertOk();
        $itemId = Order::findOrFail($orderId)->items()->firstOrFail()->id;
        $this->actingAs($this->kitchen)->patchJson($this->kitchenUrl($orderId, "/items/{$itemId}"), ['status' => 'in_progress'])->assertOk();
        $this->actingAs($this->kitchen)->patchJson($this->kitchenUrl($orderId, "/items/{$itemId}"), ['status' => 'completed'])->assertOk();
        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/packaging'))->assertOk();
        $this->actingAs($this->kitchen)->postJson($this->kitchenUrl($orderId, '/ready'))->assertOk();

        $code = $this->codeFor($orderId);
        $this->pay($orderId);
        $handover = $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), ['code' => $code])
            ->assertOk()
            ->assertJsonPath('data.status', Order::STATUS_COMPLETED)
            ->assertJsonPath('data.completed_by.id', $this->pickup->id)
            ->assertJsonPath('data.payment.status', Payment::STATUS_PAID)
            ->assertJsonPath('data.payment.recorded_by.id', $this->pickup->id);
        $this->assertNotNull($handover->json('data.completed_at_utc'));

        $customerView = $this->actingAs($this->customer)->getJson("/api/orders/{$orderId}")->assertOk();
        $customerView
            ->assertJsonPath('data.status', Order::STATUS_COMPLETED)
            ->assertJsonPath('data.status_version', 5)
            ->assertJsonPath('data.estimated_ready_at_utc', Carbon::parse($changedReadyAt)->toIso8601String())
            ->assertJsonPath('data.payment.status', Payment::STATUS_PAID)
            ->assertJsonPath('data.items.0.product_name_snapshot', 'Grilled plate')
            ->assertJsonPath('data.items.0.unit_price_cents', 800)
            ->assertJsonPath('data.items.0.line_total_cents', 800)
            ->assertJsonPath('data.status_history.4.to_status', Order::STATUS_COMPLETED)
            ->assertJsonPath('data.ready_time_history.0.reason', 'Oven maintenance')
            ->assertJsonPath('data.ready_time_history.0.new_ready_at_utc', Carbon::parse($changedReadyAt)->toIso8601String());
        $this->assertCount(5, $customerView->json('data.status_history'));
        $this->assertCount(1, $customerView->json('data.ready_time_history'));

        $managerView = $this->actingAs($this->manager)->getJson($this->managerUrl($orderId))->assertOk();
        $managerView
            ->assertJsonPath('data.status', Order::STATUS_COMPLETED)
            ->assertJsonPath('data.estimated_ready_at_utc', Carbon::parse($changedReadyAt)->toIso8601String())
            ->assertJsonPath('data.payment.status', Payment::STATUS_PAID)
            ->assertJsonPath('data.items.0.product_name_snapshot', 'Grilled plate')
            ->assertJsonPath('data.items.0.unit_price_cents', 800)
            ->assertJsonPath('data.status_history.4.to_status', Order::STATUS_COMPLETED)
            ->assertJsonPath('data.status_history.4.changed_by.id', $this->pickup->id)
            ->assertJsonPath('data.ready_time_history.0.reason', 'Oven maintenance')
            ->assertJsonPath('data.ready_time_history.0.changed_by.id', $this->manager->id);

        $fresh = Order::with(['statusHistory', 'readyTimeHistory', 'items.options', 'payment', 'pickupToken', 'completedBy'])
            ->findOrFail($orderId);
        $this->assertSame(Order::STATUS_COMPLETED, $fresh->status);
        $this->assertTrue($fresh->estimated_ready_at_utc->equalTo(Carbon::parse($changedReadyAt)));
        $this->assertSame(1, $fresh->statusHistory->where('to_status', Order::STATUS_COMPLETED)->count());
        $this->assertSame(1, $fresh->readyTimeHistory->count());
        $this->assertSame('Grilled plate', $fresh->items->first()->product_name_snapshot);
        $this->assertSame(800, $fresh->items->first()->unit_price_cents);
        $this->assertSame(Payment::STATUS_PAID, $fresh->payment->status);
        $this->assertSame($this->pickup->id, $fresh->completed_by);
        $this->assertNotNull($fresh->completed_at_utc);
        $this->assertSame($this->pickup->id, $fresh->pickupToken->used_by);
        $this->assertNotNull($fresh->pickupToken->used_at_utc);

        $pickupProjection = app(OrderPayload::class)->pickup($fresh);
        $this->assertSame($this->pickup->id, $pickupProjection['completed_by']['id']);
        $this->assertSame($this->pickup->name, $pickupProjection['completed_by']['name']);
        $this->assertSame(Carbon::parse($handover->json('data.completed_at_utc'))->toIso8601String(), $pickupProjection['completed_at_utc']);
        $this->assertSame(Payment::STATUS_PAID, $pickupProjection['payment']['status']);
    }

    public function test_order_that_is_not_ready_cannot_be_completed(): void
    {
        $orderId = $this->placeOrder($this->customer);
        $code = $this->codeFor($orderId);

        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), ['code' => $code])
            ->assertStatus(409);

        $this->assertSame(Order::STATUS_PENDING, Order::findOrFail($orderId)->status);
        $this->assertNull(PickupToken::where('order_id', $orderId)->firstOrFail()->used_at_utc);
    }

    public function test_repeated_handover_and_token_reuse_do_not_create_duplicate_completion_history(): void
    {
        [$orderId, $code] = $this->readyOrder();
        $this->pay($orderId);
        Event::fake([OrderStateChanged::class]);
        $this->handover($orderId, $code);

        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), ['code' => $code])
            ->assertStatus(409);

        $order = Order::with('statusHistory')->findOrFail($orderId);
        $this->assertSame(1, $order->statusHistory->where('to_status', Order::STATUS_COMPLETED)->count());
        $this->assertSame(5, $order->status_version);
        Event::assertDispatchedTimes(OrderStateChanged::class, 1);
    }

    public function test_unauthorized_staff_cannot_complete_another_branch_order(): void
    {
        [$orderId, $code] = $this->readyOrder();
        $this->pay($orderId);

        $this->actingAs($this->otherPickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), ['code' => $code])
            ->assertNotFound();

        $this->assertSame(Order::STATUS_READY, Order::findOrFail($orderId)->status);
        $this->assertNull(PickupToken::where('order_id', $orderId)->firstOrFail()->used_at_utc);
    }

    public function test_completed_event_is_dispatched_only_after_commit(): void
    {
        [$orderId, $code] = $this->readyOrder();
        $this->pay($orderId);

        Event::swap($this->realEvents);
        $this->app->instance('events', $this->realEvents);
        Model::setEventDispatcher($this->realEvents);
        config(['broadcasting.default' => 'null']);
        Broadcast::purge('null');

        $seen = [];
        Event::listen(OrderStateChanged::class, function (OrderStateChanged $event) use (&$seen) {
            $seen[] = [
                'change_type' => $event->changeType,
                'transaction_level' => DB::transactionLevel(),
                'status' => Order::find($event->orderId)?->status,
            ];
        });

        $this->handover($orderId, $code);

        $this->assertSame([[
            'change_type' => 'completed',
            'transaction_level' => 0,
            'status' => Order::STATUS_COMPLETED,
        ]], $seen);
    }

    public function test_pickup_queue_only_returns_ready_orders_for_the_authorized_branch(): void
    {
        $readyId = $this->placeOrder($this->customer);
        $this->advanceToReady($readyId);
        $pendingId = $this->placeOrder($this->customer);

        $this->actingAs($this->pickup)
            ->getJson($this->pickupUrl('/orders'))
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.id', $readyId)
            ->assertJsonPath('data.0.status', Order::STATUS_READY);

        $this->actingAs($this->otherPickup)
            ->getJson($this->pickupUrl('/orders', $this->otherBranch))
            ->assertOk()
            ->assertJsonCount(0, 'data');

        $this->assertNotSame($readyId, $pendingId);
    }

    public function test_handover_with_a_wrong_code_rejects_without_consuming_the_token(): void
    {
        [$orderId, $code] = $this->readyOrder();
        $this->pay($orderId);
        Event::fake([OrderStateChanged::class]);

        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), ['code' => '000000000000000000000000'])
            ->assertNotFound()
            ->assertJsonPath('message', 'That code doesn’t match this order. Check it and try again.');

        $this->assertSame(Order::STATUS_READY, Order::findOrFail($orderId)->status);
        $token = PickupToken::where('order_id', $orderId)->firstOrFail();
        $this->assertNull($token->used_at_utc);
        $this->assertSame(hash('sha256', $code), $token->token_hash);
        Event::assertNotDispatched(OrderStateChanged::class);
    }

    public function test_staff_who_picked_the_order_confirm_it_with_the_last_four_characters_once(): void
    {
        [$orderId, $code] = $this->readyOrder();
        Event::fake([OrderStateChanged::class]);

        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), ['code_last4' => strtolower(substr($code, -4)), 'record_payment' => true])
            ->assertOk()
            ->assertJsonPath('data.status', Order::STATUS_COMPLETED)
            ->assertJsonPath('data.payment.status', Payment::STATUS_PAID);

        $token = PickupToken::where('order_id', $orderId)->firstOrFail();
        $this->assertNotNull($token->used_at_utc);
        $this->assertSame($this->pickup->id, $token->used_by);
        Event::assertDispatchedTimes(OrderStateChanged::class, 1);

        // The code is used up either way: neither the last four nor the full code work again.
        foreach ([['code_last4' => substr($code, -4)], ['code' => $code]] as $body) {
            $this->actingAs($this->pickup)
                ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), $body)
                ->assertStatus(409);
        }
        $this->actingAs($this->pickup)->postJson($this->pickupUrl('/verify'), ['code' => $code])->assertStatus(409);
    }

    public function test_wrong_or_borrowed_last_four_characters_do_not_hand_the_order_over(): void
    {
        [$orderId, $code] = $this->readyOrder();
        [$otherOrderId, $otherCode] = $this->readyOrder();
        $this->pay($orderId);
        $wrong = substr($code, -4) === '0000' ? '1111' : '0000';

        foreach ([$wrong, substr($code, 0, 4), substr($code, -3), substr($code, -5)] as $attempt) {
            $this->actingAs($this->pickup)
                ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), ['code_last4' => $attempt])
                ->assertNotFound()
                ->assertJsonPath('message', 'That code doesn’t match this order. Check it and try again.');
        }
        if (substr($otherCode, -4) !== substr($code, -4)) {
            $this->actingAs($this->pickup)
                ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), ['code_last4' => substr($otherCode, -4)])
                ->assertNotFound();
        }
        // The last four of another branch's order do not work from this one's counter either.
        $this->actingAs($this->otherPickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/handover", $this->otherBranch), ['code_last4' => substr($code, -4)])
            ->assertNotFound();
        // One way at a time.
        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), ['code' => $code, 'code_last4' => substr($code, -4)])
            ->assertUnprocessable();

        $this->assertSame(Order::STATUS_READY, Order::findOrFail($orderId)->status);
        $this->assertSame(Order::STATUS_READY, Order::findOrFail($otherOrderId)->status);
        $this->assertNull(PickupToken::where('order_id', $orderId)->firstOrFail()->used_at_utc);
    }

    public function test_payment_requires_a_ready_order(): void
    {
        $orderId = $this->placeOrder($this->customer);

        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/payment"))
            ->assertStatus(409)
            ->assertJsonPath('message', 'Only ready orders can be paid at pickup.');

        $this->assertSame(Payment::STATUS_UNPAID, Payment::where('order_id', $orderId)->firstOrFail()->status);
    }

    public function test_non_pickup_roles_cannot_use_the_pickup_endpoints(): void
    {
        [$orderId, $code] = $this->readyOrder();
        $this->pay($orderId);

        foreach ([$this->manager, $this->kitchen, $this->customer] as $user) {
            $this->actingAs($user)->getJson($this->pickupUrl('/orders'))->assertNotFound();
            $this->actingAs($user)->postJson($this->pickupUrl('/verify'), ['code' => $code])->assertNotFound();
            $this->actingAs($user)
                ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), ['code' => $code])
                ->assertNotFound();
        }

        $this->assertSame(Order::STATUS_READY, Order::findOrFail($orderId)->status);
        $this->assertNull(PickupToken::where('order_id', $orderId)->firstOrFail()->used_at_utc);

        $this->app['auth']->forgetGuards();
        $this->getJson($this->pickupUrl('/orders'))->assertUnauthorized();
        $this->postJson($this->pickupUrl('/verify'), ['code' => $code])->assertUnauthorized();
    }

    public function test_handover_requires_every_item_completed_and_packaging_confirmed(): void
    {
        $orderId = $this->placeOrder($this->customer);
        $code = $this->codeFor($orderId);
        Order::findOrFail($orderId)->forceFill([
            'status' => Order::STATUS_READY,
            'status_version' => 4,
        ])->save();
        $this->pay($orderId);

        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), ['code' => $code])
            ->assertStatus(409)
            ->assertJsonPath('message', 'Every item must be completed before handover.');

        $order = Order::findOrFail($orderId);
        $order->items()->update(['preparation_status' => 'completed']);

        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), ['code' => $code])
            ->assertStatus(409)
            ->assertJsonPath('message', 'Confirm packaging before handing over the order.');

        $this->assertNull(PickupToken::where('order_id', $orderId)->firstOrFail()->used_at_utc);
        $this->assertSame(Order::STATUS_READY, Order::findOrFail($orderId)->status);
    }

    public function test_broadcast_failure_does_not_roll_back_a_completed_handover(): void
    {
        [$orderId, $code] = $this->readyOrder();
        $this->pay($orderId);

        Event::swap($this->realEvents);
        $this->app->instance('events', $this->realEvents);
        Model::setEventDispatcher($this->realEvents);
        config(['broadcasting.default' => 'null']);
        Broadcast::purge('null');

        Event::listen(OrderStateChanged::class, function (): void {
            throw new \RuntimeException('Simulated broadcast transport failure.');
        });

        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), ['code' => $code])
            ->assertOk()
            ->assertJsonPath('data.status', Order::STATUS_COMPLETED);

        $this->assertSame(Order::STATUS_COMPLETED, Order::findOrFail($orderId)->status);
        $this->assertNotNull(PickupToken::where('order_id', $orderId)->firstOrFail()->used_at_utc);
        $this->assertDatabaseHas('order_status_history', ['order_id' => $orderId, 'to_status' => Order::STATUS_COMPLETED]);
    }

    public function test_one_step_payment_and_handover_records_both_or_nothing(): void
    {
        [$orderId, $code] = $this->readyOrder();

        // A wrong code takes no payment either.
        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), ['code' => 'AAAA-BBBB-CCCC-DDDD-EEEE-FFFF', 'record_payment' => true])
            ->assertNotFound();
        $this->assertSame(Payment::STATUS_UNPAID, Order::findOrFail($orderId)->payment()->firstOrFail()->status);
        $this->assertSame(Order::STATUS_READY, Order::findOrFail($orderId)->status);

        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), ['code' => $code, 'record_payment' => true])
            ->assertOk()
            ->assertJsonPath('data.status', Order::STATUS_COMPLETED)
            ->assertJsonPath('data.payment.status', Payment::STATUS_PAID)
            ->assertJsonPath('data.payment.recorded_by.id', $this->pickup->id);
        $this->assertNotNull(PickupToken::where('order_id', $orderId)->firstOrFail()->used_at_utc);

        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), ['code' => $code, 'record_payment' => true])
            ->assertStatus(409);
    }

    public function test_one_step_payment_and_handover_sends_one_completed_event_after_commit(): void
    {
        [$orderId, $code] = $this->readyOrder();

        Event::swap($this->realEvents);
        $this->app->instance('events', $this->realEvents);
        Model::setEventDispatcher($this->realEvents);
        config(['broadcasting.default' => 'null']);
        Broadcast::purge('null');

        // What the customer's live page would see when it re-reads the order on the event.
        $seen = [];
        Event::listen(OrderStateChanged::class, function (OrderStateChanged $event) use (&$seen) {
            $order = Order::with('payment')->find($event->orderId);
            $seen[] = [
                'change_type' => $event->changeType,
                'status' => $event->status,
                'transaction_level' => DB::transactionLevel(),
                'saved_status' => $order?->status,
                'saved_payment' => $order?->payment?->status,
            ];
        });

        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$orderId}/handover"), ['code' => $code, 'record_payment' => true])
            ->assertOk();

        $this->assertSame([[
            'change_type' => 'completed',
            'status' => Order::STATUS_COMPLETED,
            'transaction_level' => 0,
            'saved_status' => Order::STATUS_COMPLETED,
            'saved_payment' => Payment::STATUS_PAID,
        ]], $seen);

        // The customer's order page then shows it collected and paid.
        $this->actingAs($this->customer)
            ->getJson("/api/orders/{$orderId}")
            ->assertOk()
            ->assertJsonPath('data.status', Order::STATUS_COMPLETED)
            ->assertJsonPath('data.payment.status', Payment::STATUS_PAID);
    }
}
