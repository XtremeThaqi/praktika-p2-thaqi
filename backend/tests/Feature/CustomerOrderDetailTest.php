<?php

namespace Tests\Feature;

use App\Events\OrderStateChanged;
use App\Models\Branch;
use App\Models\MenuCategory;
use App\Models\OpeningHour;
use App\Models\OptionChoice;
use App\Models\OptionGroup;
use App\Models\Order;
use App\Models\Product;
use App\Models\Restaurant;
use App\Models\User;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Event;
use Tests\TestCase;

/**
 * Restaurant and pickup details on the customer order endpoints (additive fields).
 */
class CustomerOrderDetailTest extends TestCase
{
    use RefreshDatabase;

    private Restaurant $restaurant;

    private Branch $branch;

    private Product $product;

    protected function setUp(): void
    {
        parent::setUp();
        Event::fake([OrderStateChanged::class]);
        Carbon::setTestNow(Carbon::parse('2026-11-18 10:00:00', 'Europe/Belgrade'));
        $this->restaurant = Restaurant::factory()->create(['name' => 'Furra e Çarshisë', 'status' => Restaurant::STATUS_APPROVED, 'approved_at' => now()]);
        $this->branch = Branch::factory()->create([
            'restaurant_id' => $this->restaurant->id,
            'name' => 'Qendër',
            'address_line_1' => 'Rruga Adem Jashari 12',
            'address_line_2' => 'Kati përdhes',
            'postal_code' => '14000',
            'city' => 'Lipjan',
            'contact_phone' => '+383 44 123 456',
            'timezone' => 'Europe/Belgrade',
            'pickup_instructions' => 'Collect at the side window.',
        ]);
        // Created out of order on purpose: the response must sort by weekday, then opening time.
        OpeningHour::create(['branch_id' => $this->branch->id, 'weekday' => 5, 'opens_at' => '18:00', 'closes_at' => '02:00', 'closes_next_day' => true]);
        OpeningHour::create(['branch_id' => $this->branch->id, 'weekday' => 1, 'opens_at' => '09:00', 'closes_at' => '17:00']);
        $this->product = $this->productFor($this->branch);
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function productFor(Branch $branch): Product
    {
        $category = MenuCategory::factory()->create(['branch_id' => $branch->id, 'is_active' => true]);

        return Product::factory()->create(['branch_id' => $branch->id, 'menu_category_id' => $category->id, 'name' => 'Pite me spinaq', 'price_cents' => 450, 'is_available' => true]);
    }

    /** @var array<int, OptionChoice> */
    private array $choices = [];

    private function choiceFor(Branch $branch): OptionChoice
    {
        return $this->choices[$branch->id] ??= OptionChoice::factory()->create([
            'option_group_id' => OptionGroup::factory()->create(['branch_id' => $branch->id, 'name' => 'Size'])->id,
            'name' => 'Large',
        ]);
    }

    /** An order as checkout stores it: items with options, payment and status history. */
    private function orderFor(User $customer, ?Branch $branch = null, ?Product $product = null, string $status = 'pending'): Order
    {
        $branch ??= $this->branch;
        $product ??= $this->product;
        $order = Order::create(['branch_id' => $branch->id, 'customer_id' => $customer->id, 'pickup_mode' => 'asap', 'status' => $status, 'status_version' => 1, 'total_cents' => 900]);
        foreach ([1, 2] as $quantity) {
            $item = $order->items()->create(['product_id' => $product->id, 'product_name_snapshot' => $product->name, 'quantity' => $quantity, 'unit_price_cents' => 450, 'line_total_cents' => 450 * $quantity]);
            $item->options()->create(['option_choice_id' => $this->choiceFor($branch)->id, 'group_name_snapshot' => 'Size', 'choice_name_snapshot' => 'Large', 'price_delta_cents_snapshot' => 0]);
        }
        $order->statusHistory()->create(['version' => 1, 'to_status' => $status, 'changed_at_utc' => now()->utc()]);
        $order->payment()->create(['status' => 'unpaid', 'amount_cents' => 900]);

        return $order;
    }

    public function test_order_detail_adds_restaurant_and_where_and_when_to_collect(): void
    {
        $customer = User::factory()->create();
        $order = $this->orderFor($customer);

        $response = $this->actingAs($customer)->getJson("/api/orders/{$order->id}")->assertOk();

        $response->assertJsonPath('data.restaurant', ['id' => $this->restaurant->id, 'name' => 'Furra e Çarshisë']);
        $response->assertJsonPath('data.branch', [
            'id' => $this->branch->id,
            'name' => 'Qendër',
            'city' => 'Lipjan',
            'timezone' => 'Europe/Belgrade',
            'pickup_instructions' => 'Collect at the side window.',
            'address_line_1' => 'Rruga Adem Jashari 12',
            'address_line_2' => 'Kati përdhes',
            'postal_code' => '14000',
            'contact_phone' => '+383 44 123 456',
            'opening_hours' => [
                ['weekday' => 1, 'opens_at' => '09:00', 'closes_at' => '17:00', 'closes_next_day' => false],
                ['weekday' => 5, 'opens_at' => '18:00', 'closes_at' => '02:00', 'closes_next_day' => true],
            ],
        ]);

        // Existing fields are unchanged.
        $response->assertJsonPath('data.id', $order->id)
            ->assertJsonPath('data.branch_id', $this->branch->id)
            ->assertJsonPath('data.status', 'pending')
            ->assertJsonPath('data.total_cents', 900)
            ->assertJsonPath('data.payment', ['status' => 'unpaid'])
            ->assertJsonCount(2, 'data.items')
            ->assertJsonCount(1, 'data.status_history')
            ->assertJsonStructure(['data' => ['pickup_mode', 'requested_pickup_at_utc', 'estimated_ready_at_utc', 'server_time_utc', 'created_at', 'ready_time_history']]);
    }

    public function test_missing_phone_address_and_hours_come_back_as_null(): void
    {
        $bare = Branch::factory()->create(['restaurant_id' => $this->restaurant->id, 'contact_phone' => '  ', 'address_line_2' => null, 'postal_code' => null, 'pickup_instructions' => null]);
        $customer = User::factory()->create();
        $order = $this->orderFor($customer, $bare, $this->productFor($bare));

        $this->actingAs($customer)->getJson("/api/orders/{$order->id}")->assertOk()
            ->assertJsonPath('data.branch.contact_phone', null)
            ->assertJsonPath('data.branch.address_line_2', null)
            ->assertJsonPath('data.branch.postal_code', null)
            ->assertJsonPath('data.branch.pickup_instructions', null)
            ->assertJsonPath('data.branch.opening_hours', null)
            ->assertJsonPath('data.restaurant.name', 'Furra e Çarshisë');
    }

    public function test_order_list_adds_the_restaurant_name_only(): void
    {
        $customer = User::factory()->create();
        $this->orderFor($customer);

        $response = $this->actingAs($customer)->getJson('/api/orders')->assertOk()
            ->assertJsonCount(1, 'data.data')
            ->assertJsonPath('data.data.0.restaurant', ['id' => $this->restaurant->id, 'name' => 'Furra e Çarshisë'])
            ->assertJsonPath('data.data.0.branch.name', 'Qendër')
            ->assertJsonPath('data.data.0.branch.pickup_instructions', 'Collect at the side window.');

        $branch = $response->json('data.data.0.branch');
        foreach (['address_line_1', 'contact_phone', 'opening_hours'] as $detailOnly) {
            $this->assertArrayNotHasKey($detailOnly, $branch);
        }
    }

    public function test_customer_cannot_see_another_customers_order_or_its_details(): void
    {
        $owner = User::factory()->create();
        $other = User::factory()->create();
        $order = $this->orderFor($owner);

        $this->actingAs($other)->getJson("/api/orders/{$order->id}")->assertNotFound()->assertJsonMissingPath('data.branch.contact_phone');
        $this->actingAs($other)->getJson('/api/orders')->assertOk()->assertJsonCount(0, 'data.data');
        $this->actingAs($owner)->getJson('/api/orders')->assertOk()->assertJsonCount(1, 'data.data');
    }

    public function test_guests_get_no_order_details(): void
    {
        $order = $this->orderFor(User::factory()->create());

        $this->getJson("/api/orders/{$order->id}")->assertUnauthorized();
        $this->getJson('/api/orders')->assertUnauthorized();
    }

    public function test_cancel_response_carries_the_same_detail_fields(): void
    {
        $customer = User::factory()->create();
        $order = $this->orderFor($customer);

        $this->actingAs($customer)->postJson("/api/orders/{$order->id}/cancel")->assertOk()
            ->assertJsonPath('data.status', 'cancelled')
            ->assertJsonPath('data.restaurant.name', 'Furra e Çarshisë')
            ->assertJsonPath('data.branch.contact_phone', '+383 44 123 456')
            ->assertJsonCount(2, 'data.branch.opening_hours');
    }

    public function test_can_cancel_follows_the_customer_cancel_rule(): void
    {
        $customer = User::factory()->create();
        $expectedById = [];
        foreach (['pending' => true, 'accepted' => false, 'preparing' => false, 'ready' => false, 'completed' => false, 'rejected' => false, 'cancelled' => false] as $status => $expected) {
            $order = $this->orderFor($customer, status: $status);
            $expectedById[$order->id] = $expected;
            $this->actingAs($customer)->getJson("/api/orders/{$order->id}")->assertOk()->assertJsonPath('data.can_cancel', $expected);
        }
        // The list carries the same flag (order of equal timestamps is not fixed, so match by id).
        $listed = collect($this->actingAs($customer)->getJson('/api/orders')->assertOk()->json('data.data'))->mapWithKeys(fn ($order) => [$order['id'] => $order['can_cancel']])->all();
        ksort($listed);
        $this->assertSame($expectedById, $listed);
    }

    public function test_cancel_is_refused_once_the_restaurant_has_accepted_and_nothing_changes(): void
    {
        $customer = User::factory()->create();
        $order = $this->orderFor($customer, status: 'accepted');

        $this->actingAs($customer)->postJson("/api/orders/{$order->id}/cancel")->assertStatus(409);
        $this->assertSame('accepted', $order->fresh()->status);
        $this->actingAs($customer)->getJson("/api/orders/{$order->id}")->assertJsonPath('data.status', 'accepted')->assertJsonPath('data.can_cancel', false);
    }

    public function test_a_pending_cancel_returns_the_cancelled_order_that_can_no_longer_be_cancelled(): void
    {
        $customer = User::factory()->create();
        $order = $this->orderFor($customer);

        $this->actingAs($customer)->postJson("/api/orders/{$order->id}/cancel")->assertOk()
            ->assertJsonPath('data.status', 'cancelled')
            ->assertJsonPath('data.can_cancel', false);
    }

    public function test_order_list_makes_a_fixed_number_of_queries_regardless_of_order_count(): void
    {
        $customer = User::factory()->create();
        $this->orderFor($customer);
        $few = $this->countListQueries($customer, 1);

        // More orders, spread over a second restaurant and branch.
        $otherRestaurant = Restaurant::factory()->create(['status' => Restaurant::STATUS_APPROVED, 'approved_at' => now()]);
        $otherBranch = Branch::factory()->create(['restaurant_id' => $otherRestaurant->id]);
        $otherProduct = $this->productFor($otherBranch);
        foreach (range(1, 4) as $_) {
            $this->orderFor($customer);
            $this->orderFor($customer, $otherBranch, $otherProduct, 'completed');
        }
        $many = $this->countListQueries($customer, 9);

        $this->assertSame($few, $many, "The order list ran {$few} queries for 1 order but {$many} for 9.");
    }

    private function countListQueries(User $customer, int $expectedOrders): int
    {
        $this->actingAs($customer);
        DB::flushQueryLog();
        DB::enableQueryLog();
        $this->getJson('/api/orders')->assertOk()->assertJsonCount($expectedOrders, 'data.data');
        $count = count(DB::getQueryLog());
        DB::disableQueryLog();

        return $count;
    }
}
