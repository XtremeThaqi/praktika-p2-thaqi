<?php

namespace Tests\Feature;

use App\Events\OrderStateChanged;
use App\Models\Branch;
use App\Models\Order;
use App\Models\Restaurant;
use App\Models\User;
use App\Notifications\OrderAcceptedNotification;
use App\Notifications\OrderCancelledNotification;
use App\Notifications\OrderDeadlineChangedNotification;
use App\Notifications\OrderReadyNotification;
use App\Notifications\OrderRejectedNotification;
use App\Support\OrderNotificationPublisher;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Notifications\Events\BroadcastNotificationCreated;
use Illuminate\Support\Facades\Event;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * Customer notifications are broadcast on a private per-user channel, in
 * addition to (never instead of) the saved database notification.
 */
class CustomerNotificationBroadcastTest extends TestCase
{
    use RefreshDatabase;

    private function authorize(?User $user, string $channel): TestResponse
    {
        $request = $user ? $this->actingAs($user) : $this;

        return $request->postJson('/api/broadcasting/auth', ['socket_id' => '1234.5678', 'channel_name' => $channel]);
    }

    private function orderFor(User $customer): Order
    {
        $restaurant = Restaurant::factory()->create(['name' => 'Demo Pizzeria Ardhi', 'status' => Restaurant::STATUS_APPROVED, 'approved_at' => now()]);
        $branch = Branch::factory()->create(['restaurant_id' => $restaurant->id]);

        return Order::create(['branch_id' => $branch->id, 'customer_id' => $customer->id, 'pickup_mode' => 'asap', 'status' => 'ready', 'status_version' => 4, 'total_cents' => 350]);
    }

    public function test_a_customer_can_listen_only_to_their_own_notification_channel(): void
    {
        $customer = User::factory()->create();
        $other = User::factory()->create();

        $this->authorize($customer, "private-users.{$customer->id}")->assertOk();
        $this->authorize($customer, "private-users.{$other->id}")->assertForbidden();
        $this->authorize($customer, 'private-users.abc')->assertForbidden();
    }

    public function test_a_guest_cannot_listen_to_any_user_channel(): void
    {
        $customer = User::factory()->create();

        $this->authorize(null, "private-users.{$customer->id}")->assertUnauthorized();
    }

    public function test_notifications_are_broadcast_to_the_customers_own_channel(): void
    {
        $customer = User::factory()->create();
        $this->assertSame("users.{$customer->id}", $customer->receivesBroadcastNotificationsOn());
        $this->assertSame(['database', 'broadcast'], (new OrderReadyNotification($this->orderFor($customer)))->via($customer));
        $this->assertSame(['database', 'broadcast'], (new OrderDeadlineChangedNotification($this->orderFor($customer)))->via($customer));
        $this->assertSame(['database', 'broadcast'], (new OrderAcceptedNotification($this->orderFor($customer)))->via($customer));
        $this->assertSame(['database', 'broadcast'], (new OrderRejectedNotification($this->orderFor($customer)))->via($customer));
        $this->assertSame(['database', 'broadcast'], (new OrderCancelledNotification($this->orderFor($customer)))->via($customer));
    }

    public function test_a_ready_order_saves_the_notification_and_broadcasts_it_privately(): void
    {
        Event::fake([BroadcastNotificationCreated::class, OrderStateChanged::class]);
        $customer = User::factory()->create();
        $other = User::factory()->create();
        $order = $this->orderFor($customer);

        app(OrderNotificationPublisher::class)->publish($order, 'ready');

        // The saved notification is unchanged.
        $this->assertSame(1, $customer->notifications()->count());
        $saved = $customer->notifications()->first();
        $this->assertSame('Order ready for pickup', $saved->data['title']);
        $this->assertSame(0, $other->notifications()->count());

        Event::assertDispatched(BroadcastNotificationCreated::class, function (BroadcastNotificationCreated $event) use ($customer, $order, $saved): bool {
            $channels = array_map(fn ($channel) => $channel->name, $event->broadcastOn());
            $payload = $event->broadcastWith();

            return $channels === ["private-users.{$customer->id}"]
                && $payload['id'] === $saved->id
                && $payload['kind'] === 'order_ready'
                && $payload['title'] === 'Order ready for pickup'
                && $payload['message'] === "Order #{$order->id} from Demo Pizzeria Ardhi is ready for pickup."
                && $payload['restaurant_name'] === 'Demo Pizzeria Ardhi'
                && $payload['order_id'] === $order->id
                && $payload['tracking_path'] === "/orders/{$order->id}";
        });
        Event::assertDispatchedTimes(BroadcastNotificationCreated::class, 1);
    }

    public function test_status_changes_without_a_notification_broadcast_nothing_to_the_user_channel(): void
    {
        Event::fake([BroadcastNotificationCreated::class, OrderStateChanged::class]);
        $customer = User::factory()->create();

        app(OrderNotificationPublisher::class)->publish($this->orderFor($customer), 'preparation_started');

        $this->assertSame(0, $customer->notifications()->count());
        Event::assertNotDispatched(BroadcastNotificationCreated::class);
    }
}
