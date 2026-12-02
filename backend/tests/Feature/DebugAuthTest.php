<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Order;
use App\Models\Restaurant;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DebugAuthTest extends TestCase
{
    use RefreshDatabase;

    public function test_debug_user_switching(): void
    {
        $r = Restaurant::factory()->create(['status' => Restaurant::STATUS_APPROVED, 'approved_at' => now()]);
        $b = Branch::factory()->create(['restaurant_id' => $r->id]);
        $owner = User::factory()->create();
        $other = User::factory()->create();
        $order = Order::create([
            'branch_id' => $b->id, 'customer_id' => $owner->id,
            'pickup_mode' => 'asap', 'status' => Order::STATUS_PENDING,
            'status_version' => 1, 'total_cents' => 1000,
        ]);
        $first = $this->actingAs($owner)->postJson('/api/broadcasting/auth', ['socket_id' => '1234.5678', 'channel_name' => "private-orders.{$order->id}"]);
        $first->assertOk();
        $second = $this->actingAs($other)->postJson('/api/broadcasting/auth', ['socket_id' => '1234.5678', 'channel_name' => "private-orders.{$order->id}"]);
        $second->assertForbidden();
    }
}
