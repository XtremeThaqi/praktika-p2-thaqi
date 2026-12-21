<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\MenuCategory;
use App\Models\OpeningHour;
use App\Models\Order;
use App\Models\Payment;
use App\Models\Product;
use App\Models\Restaurant;
use App\Models\StaffMembership;
use App\Models\Station;
use App\Models\User;
use App\Support\PickupTokenService;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class SecurityHardeningTest extends TestCase
{
    use RefreshDatabase;

    private Branch $branch;

    private Branch $otherBranch;

    private Product $product;

    private Station $station;

    private User $customer;

    private User $manager;

    private User $kitchen;

    private User $pickup;

    private User $otherManager;

    private User $otherKitchen;

    private User $otherPickup;

    private int $sequence = 0;

    protected function setUp(): void
    {
        parent::setUp();

        // Keep every limiter assertion deterministic and isolated from the
        // preceding test's request counters.
        Cache::flush();

        Carbon::setTestNow(Carbon::parse('2026-11-19 10:00:00', 'Europe/Belgrade'));

        $restaurant = Restaurant::factory()->create([
            'status' => Restaurant::STATUS_APPROVED,
            'approved_at' => now(),
        ]);
        $this->branch = Branch::factory()->create([
            'restaurant_id' => $restaurant->id,
            'timezone' => 'Europe/Belgrade',
            'slot_interval_minutes' => 30,
            'advance_booking_days' => 2,
            'max_pickup_orders_per_slot' => 2,
        ]);
        $this->otherBranch = Branch::factory()->create([
            'restaurant_id' => $restaurant->id,
            'timezone' => 'Europe/Belgrade',
        ]);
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

        $this->customer = User::factory()->create(['email' => 'private.customer@example.com']);
        $this->manager = $this->staffMember($this->branch, StaffMembership::ROLE_MANAGER);
        $this->kitchen = $this->staffMember($this->branch, StaffMembership::ROLE_KITCHEN);
        $this->pickup = $this->staffMember($this->branch, StaffMembership::ROLE_PICKUP);
        $this->otherManager = $this->staffMember($this->otherBranch, StaffMembership::ROLE_MANAGER);
        $this->otherKitchen = $this->staffMember($this->otherBranch, StaffMembership::ROLE_KITCHEN);
        $this->otherPickup = $this->staffMember($this->otherBranch, StaffMembership::ROLE_PICKUP);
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

    private function orderPayload(array $overrides = []): array
    {
        return array_merge([
            'branch_id' => $this->branch->id,
            'pickup_mode' => 'asap',
            'expected_total_cents' => 800,
            'lines' => [[
                'product_id' => $this->product->id,
                'choice_ids' => [],
                'quantity' => 1,
            ]],
        ], $overrides);
    }

    private function createOrder(User $user, string $key, array $overrides = [])
    {
        return $this->actingAs($user)
            ->withHeader('Idempotency-Key', $key)
            ->postJson('/api/orders', $this->orderPayload($overrides));
    }

    private function readyOrder(User $customer): Order
    {
        $order = Order::create([
            'branch_id' => $this->branch->id,
            'customer_id' => $customer->id,
            'pickup_mode' => 'asap',
            'status' => Order::STATUS_READY,
            'status_version' => 2,
            'total_cents' => 800,
            'estimated_ready_at_utc' => now()->addMinutes(15)->utc(),
            'preparation_started_at_utc' => now()->subMinutes(5)->utc(),
            'packaging_confirmed_at_utc' => now()->utc(),
            'packaging_confirmed_by' => $this->kitchen->id,
        ]);

        $order->items()->create([
            'product_id' => $this->product->id,
            'station_id' => $this->station->id,
            'station_name_snapshot' => $this->station->name,
            'product_name_snapshot' => $this->product->name,
            'quantity' => 1,
            'unit_price_cents' => 800,
            'line_total_cents' => 800,
            'note' => '<script>alert(1)</script>',
            'preparation_status' => 'completed',
            'preparation_started_at_utc' => now()->subMinutes(5)->utc(),
            'preparation_completed_at_utc' => now()->utc(),
            'completed_by' => $this->kitchen->id,
        ]);

        $order->payment()->create(['status' => Payment::STATUS_UNPAID, 'amount_cents' => 800]);
        app(PickupTokenService::class)->issue($order);

        return $order->fresh();
    }

    private function pickupUrl(string $suffix = '', ?Branch $branch = null): string
    {
        return '/api/pickup/branches/'.($branch ?? $this->branch)->id.$suffix;
    }

    public function test_order_creation_is_rate_limited_after_ten_requests_per_minute(): void
    {
        $user = User::factory()->create();

        for ($request = 1; $request <= 10; $request++) {
            $this->createOrder($user, 'order-limit-'.$request)->assertCreated();
        }

        $this->createOrder($user, 'order-limit-11')->assertStatus(429);
        $this->assertSame(10, Order::count());
    }

    public function test_order_limiter_is_scoped_by_authenticated_identity_and_ip(): void
    {
        $first = User::factory()->create();
        for ($request = 1; $request <= 10; $request++) {
            $this->createOrder($first, 'identity-first-'.$request)->assertCreated();
        }
        $this->createOrder($first, 'identity-first-11')->assertStatus(429);

        $second = User::factory()->create();
        $this->createOrder($second, 'identity-second-1')->assertCreated();

        $third = User::factory()->create();
        $this->withServerVariables(['REMOTE_ADDR' => '10.20.30.40']);
        for ($request = 1; $request <= 10; $request++) {
            $this->createOrder($third, 'ip-first-'.$request)->assertCreated();
        }
        $this->createOrder($third, 'ip-first-11')->assertStatus(429);

        $this->withServerVariables(['REMOTE_ADDR' => '10.20.30.41']);
        $this->createOrder($third, 'ip-second-1')->assertCreated();
    }

    public function test_idempotent_order_retries_stay_within_the_configured_budget(): void
    {
        $user = User::factory()->create();
        $orderId = $this->createOrder($user, 'idempotent-budget')->assertCreated()->json('data.id');

        for ($retry = 1; $retry <= 9; $retry++) {
            $this->createOrder($user, 'idempotent-budget')
                ->assertOk()
                ->assertJsonPath('idempotent', true)
                ->assertJsonPath('data.id', $orderId);
        }

        $this->createOrder($user, 'idempotent-budget')->assertStatus(429);
        $this->assertSame(1, Order::count());
    }

    public function test_pickup_code_verification_remains_rate_limited(): void
    {
        for ($attempt = 1; $attempt <= 20; $attempt++) {
            $this->actingAs($this->pickup)
                ->postJson($this->pickupUrl('/verify'), ['code' => '000000000000000000000000'])
                ->assertNotFound();
        }

        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl('/verify'), ['code' => '000000000000000000000000'])
            ->assertStatus(429);
    }

    public function test_handover_code_verification_is_rate_limited_without_consuming_the_token(): void
    {
        $order = $this->readyOrder($this->customer);

        for ($attempt = 1; $attempt <= 20; $attempt++) {
            $this->actingAs($this->pickup)
                ->postJson($this->pickupUrl("/orders/{$order->id}/handover"), ['code' => '000000000000000000000000'])
                ->assertNotFound();
        }

        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$order->id}/handover"), ['code' => '000000000000000000000000'])
            ->assertStatus(429);

        $this->assertSame(Order::STATUS_READY, $order->fresh()->status);
        $this->assertNull($order->pickupToken()->firstOrFail()->used_at_utc);
    }

    public function test_last_four_characters_handover_shares_the_same_rate_limit(): void
    {
        $order = $this->readyOrder($this->customer);

        for ($attempt = 1; $attempt <= 20; $attempt++) {
            $this->actingAs($this->pickup)
                ->postJson($this->pickupUrl("/orders/{$order->id}/handover"), ['code_last4' => $attempt % 2 ? 'ZZZZ' : 'YYYY'])
                ->assertNotFound();
        }

        $this->actingAs($this->pickup)
            ->postJson($this->pickupUrl("/orders/{$order->id}/handover"), ['code_last4' => 'XXXX'])
            ->assertStatus(429);

        $this->assertSame(Order::STATUS_READY, $order->fresh()->status);
        $this->assertNull($order->pickupToken()->firstOrFail()->used_at_utc);
    }

    public function test_roles_cannot_use_manager_kitchen_or_pickup_operations_outside_their_role(): void
    {
        $endpoints = [
            StaffMembership::ROLE_MANAGER => "/api/manage/branches/{$this->branch->id}/orders",
            StaffMembership::ROLE_KITCHEN => "/api/kitchen/branches/{$this->branch->id}/orders",
            StaffMembership::ROLE_PICKUP => $this->pickupUrl('/orders'),
        ];
        $users = [
            StaffMembership::ROLE_MANAGER => $this->manager,
            StaffMembership::ROLE_KITCHEN => $this->kitchen,
            StaffMembership::ROLE_PICKUP => $this->pickup,
            'customer' => $this->customer,
        ];

        foreach ($users as $role => $user) {
            foreach ($endpoints as $requiredRole => $url) {
                if ($role === $requiredRole) {
                    continue;
                }

                $this->actingAs($user)->getJson($url)->assertNotFound();
            }
        }
    }

    public function test_foreign_branch_staff_cannot_access_another_branch(): void
    {
        $this->actingAs($this->manager)
            ->getJson("/api/manage/branches/{$this->otherBranch->id}/orders")
            ->assertNotFound();
        $this->actingAs($this->kitchen)
            ->getJson("/api/kitchen/branches/{$this->otherBranch->id}/orders")
            ->assertNotFound();
        $this->actingAs($this->pickup)
            ->getJson($this->pickupUrl('/orders', $this->otherBranch))
            ->assertNotFound();

        $this->actingAs($this->otherManager)
            ->getJson("/api/manage/branches/{$this->branch->id}/orders")
            ->assertNotFound();
        $this->actingAs($this->otherKitchen)
            ->getJson("/api/kitchen/branches/{$this->branch->id}/orders")
            ->assertNotFound();
        $this->actingAs($this->otherPickup)
            ->getJson($this->pickupUrl('/orders'))
            ->assertNotFound();
    }

    public function test_inactive_memberships_cannot_access_branch_resources_or_channels(): void
    {
        $this->actingAs($this->manager)
            ->getJson("/api/manage/branches/{$this->branch->id}/orders")
            ->assertOk();
        $this->actingAs($this->pickup)
            ->getJson($this->pickupUrl('/orders'))
            ->assertOk();

        $this->manager->staffMemberships()->update(['is_active' => false]);
        $this->pickup->staffMemberships()->update(['is_active' => false]);

        $this->actingAs($this->manager)
            ->getJson("/api/manage/branches/{$this->branch->id}/orders")
            ->assertNotFound();
        $this->actingAs($this->manager)
            ->getJson("/api/staff/branches/{$this->branch->id}/context")
            ->assertNotFound();
        $this->actingAs($this->pickup)
            ->getJson($this->pickupUrl('/orders'))
            ->assertNotFound();

        $this->actingAs($this->manager)
            ->postJson('/api/broadcasting/auth', [
                'socket_id' => '1234.5678',
                'channel_name' => "private-branches.{$this->branch->id}.orders",
            ])
            ->assertForbidden();
        $this->actingAs($this->pickup)
            ->postJson('/api/broadcasting/auth', [
                'socket_id' => '1234.5678',
                'channel_name' => "private-branches.{$this->branch->id}.orders",
            ])
            ->assertForbidden();
    }

    public function test_staff_projections_do_not_expose_customer_contact_details(): void
    {
        $order = $this->readyOrder($this->customer);

        $manager = $this->actingAs($this->manager)
            ->getJson("/api/manage/branches/{$this->branch->id}/orders/{$order->id}")
            ->assertOk()
            ->assertJsonPath('data.customer.name', $this->customer->name)
            ->assertJsonMissingPath('data.customer.email');
        $this->assertStringNotContainsString($this->customer->email, $manager->getContent());

        $kitchen = $this->actingAs($this->kitchen)
            ->getJson("/api/kitchen/branches/{$this->branch->id}/orders/{$order->id}")
            ->assertOk()
            ->assertJsonPath('data.customer.name', $this->customer->name)
            ->assertJsonMissingPath('data.customer.email');
        $this->assertStringNotContainsString($this->customer->email, $kitchen->getContent());

        $pickup = $this->actingAs($this->pickup)
            ->getJson($this->pickupUrl('/orders'))
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('data.0.customer.name', $this->customer->name)
            ->assertJsonMissingPath('data.0.customer.email');
        $this->assertStringNotContainsString($this->customer->email, $pickup->getContent());
    }

    public function test_invalid_and_disallowed_image_uploads_are_rejected(): void
    {
        Storage::fake('public');
        $category = MenuCategory::factory()->create(['branch_id' => $this->branch->id]);
        $product = Product::factory()->create([
            'branch_id' => $this->branch->id,
            'menu_category_id' => $category->id,
        ]);
        $url = "/api/manage/branches/{$this->branch->id}/menu/products/{$product->id}/image";

        $this->actingAs($this->manager)
            ->post($url, ['image' => UploadedFile::fake()->createWithContent('payload.png', '<?php echo "not an image"; ?>')], ['Accept' => 'application/json'])
            ->assertUnprocessable();
        $this->actingAs($this->manager)
            ->post($url, ['image' => UploadedFile::fake()->create('bad.svg', 1, 'image/svg+xml')], ['Accept' => 'application/json'])
            ->assertUnprocessable();

        $this->assertNull($product->fresh()->image_path);
        $this->assertSame([], Storage::disk('public')->allFiles());
    }

    public function test_unexpected_privileged_order_fields_are_rejected(): void
    {
        $user = User::factory()->create();

        $this->createOrder($user, 'privileged-total', ['total_cents' => 1])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('request');

        $payload = $this->orderPayload();
        $payload['lines'][0]['unit_price_cents'] = 1;
        $this->actingAs($user)
            ->withHeader('Idempotency-Key', 'privileged-line')
            ->postJson('/api/orders', $payload)
            ->assertUnprocessable();

        $this->assertSame(0, Order::count());
    }
}
