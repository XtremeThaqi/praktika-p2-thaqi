<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\Order;
use App\Models\Product;
use App\Models\User;
use App\Support\DemoMode;
use Carbon\Carbon;
use Database\Seeders\FoundationDemoSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Event;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class DemoModeTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        Storage::fake('public');
        Event::fake();
        config()->set('demo.enabled', true);
        config()->set('sanctum.stateful', ['localhost:5173']);
        $this->withHeader('Origin', 'http://localhost:5173');
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function seedDemo(): Branch
    {
        $this->artisan('sofra:demo-seed')->assertSuccessful();

        return Branch::where('slug', 'qender')->whereHas('restaurant', fn ($query) => $query->where('slug', 'demo-pizzeria-ardhi'))->firstOrFail();
    }

    private function account(string $role): User
    {
        return User::where('email', DemoMode::ACCOUNTS[$role])->firstOrFail();
    }

    /** @return array<string, array{string}> */
    public static function roles(): array
    {
        return array_combine(array_keys(DemoMode::ACCOUNTS), array_map(fn ($role) => [$role], array_keys(DemoMode::ACCOUNTS)));
    }

    #[DataProvider('roles')]
    public function test_a_visitor_signs_in_by_role_without_a_password(string $role): void
    {
        $this->seed(FoundationDemoSeeder::class);

        $this->postJson('/api/auth/demo-login', ['role' => $role])->assertOk()
            ->assertJsonPath('data.email', DemoMode::ACCOUNTS[$role])
            ->assertJsonPath('data.is_platform_admin', $role === 'admin')
            ->assertJsonMissingPath('data.password');
        $this->getJson('/api/auth/me')->assertOk()->assertJsonPath('data.email', DemoMode::ACCOUNTS[$role]);
    }

    public function test_role_sign_in_does_not_exist_outside_demo_mode(): void
    {
        $this->seed(FoundationDemoSeeder::class);
        config()->set('demo.enabled', false);

        $this->postJson('/api/auth/demo-login', ['role' => 'admin'])->assertNotFound();
        $this->getJson('/api/auth/me')->assertUnauthorized();
    }

    public function test_only_the_listed_roles_can_be_chosen(): void
    {
        $this->seed(FoundationDemoSeeder::class);

        foreach (['', 'owner', 'admin@demo.sofra.invalid', ['admin']] as $role) {
            $this->postJson('/api/auth/demo-login', ['role' => $role])->assertUnprocessable();
        }
        $this->getJson('/api/auth/me')->assertUnauthorized();
    }

    public function test_the_demo_administrator_sees_everything_and_changes_nothing(): void
    {
        $branch = $this->seedDemo();
        $customer = $this->account('customer');
        $this->actingAs($this->account('admin'));

        foreach (['/api/admin/overview', '/api/admin/users', '/api/admin/restaurants', '/api/admin/categories', "/api/manage/branches/{$branch->id}/orders"] as $path) {
            $this->getJson($path)->assertOk();
        }
        foreach ([
            ['POST', "/api/admin/users/{$customer->id}/suspend"],
            ['POST', "/api/admin/restaurants/{$branch->restaurant_id}/suspend"],
            ['POST', "/api/admin/branches/{$branch->id}/suspend"],
            ['POST', '/api/admin/categories'],
            ['PUT', "/api/manage/branches/{$branch->id}/opening-hours"],
            ['POST', "/api/manage/branches/{$branch->id}/menu/categories"],
            ['PATCH', '/api/auth/profile'],
        ] as [$method, $path]) {
            $this->json($method, $path, ['reason' => 'A visitor tries this.', 'name' => 'Changed'])->assertForbidden()->assertJsonPath('code', 'demo_restricted');
        }
        $this->assertNull($customer->fresh()->suspended_at);
        $this->assertSame(Branch::STATUS_ACTIVE, $branch->fresh()->status);
        $this->postJson('/api/auth/logout')->assertNoContent();
    }

    public function test_shared_staff_cannot_upload_files_close_the_restaurant_or_change_people(): void
    {
        $branch = $this->seedDemo();
        $product = Product::where('branch_id', $branch->id)->firstOrFail();
        $membership = $branch->staffMemberships()->firstOrFail();
        $photo = $product->image_path;
        $this->actingAs($this->account('manager'));

        $this->post("/api/manage/branches/{$branch->id}/menu/products/{$product->id}/image", ['image' => UploadedFile::fake()->create('photo.png', 10, 'image/png')], ['Accept' => 'application/json'])
            ->assertForbidden()->assertJsonPath('code', 'demo_restricted');
        foreach ([
            ['DELETE', "/api/manage/branches/{$branch->id}/menu/products/{$product->id}/image"],
            ['PATCH', "/api/manage/branches/{$branch->id}"],
            ['PUT', "/api/manage/branches/{$branch->id}/opening-hours"],
            ['PUT', "/api/manage/branches/{$branch->id}/pickup-settings"],
            ['POST', "/api/staff/branches/{$branch->id}/memberships"],
            ['PATCH', "/api/staff/branches/{$branch->id}/memberships/{$membership->id}"],
            ['PATCH', '/api/auth/profile'],
        ] as [$method, $path]) {
            $this->json($method, $path, ['name' => 'Changed', 'is_active' => false])->assertForbidden()->assertJsonPath('code', 'demo_restricted');
        }
        $this->assertSame($photo, $product->fresh()->image_path);
        $this->assertTrue($membership->fresh()->is_active);
        $this->assertSame('Demo Manager', $this->account('manager')->name);
    }

    public function test_the_whole_order_flow_and_menu_edits_still_work(): void
    {
        $branch = $this->seedDemo();
        $product = Product::where('branch_id', $branch->id)->where('slug', 'demo-menu-item-4')->firstOrFail();
        $order = $this->actingAs($this->account('customer'))->postJson('/api/orders', [
            'branch_id' => $branch->id,
            'pickup_mode' => 'asap',
            'expected_total_cents' => $product->price_cents,
            'lines' => [['product_id' => $product->id, 'choice_ids' => [], 'quantity' => 1, 'note' => null]],
        ], ['Idempotency-Key' => 'demo-mode-flow-1'])->assertCreated()->json('data.id');
        $code = $this->getJson("/api/orders/{$order}/pickup-code")->assertOk()->json('data.code');

        $this->actingAs($this->account('manager'));
        $this->postJson("/api/manage/branches/{$branch->id}/orders/{$order}/accept", ['estimated_ready_at' => now()->addMinutes(20)->toIso8601String()])->assertOk();
        $this->patchJson("/api/manage/branches/{$branch->id}/menu/products/{$product->id}", ['description' => 'Edited by a visitor.'])->assertOk();

        $this->actingAs($this->account('kitchen'));
        $this->postJson("/api/kitchen/branches/{$branch->id}/orders/{$order}/start")->assertOk();
        $item = Order::findOrFail($order)->items()->firstOrFail();
        foreach (['in_progress', 'completed'] as $status) {
            $this->patchJson("/api/kitchen/branches/{$branch->id}/orders/{$order}/items/{$item->id}", ['status' => $status])->assertOk();
        }
        $this->postJson("/api/kitchen/branches/{$branch->id}/orders/{$order}/packaging")->assertOk();
        $this->postJson("/api/kitchen/branches/{$branch->id}/orders/{$order}/ready")->assertOk();

        $this->actingAs($this->account('pickup'));
        $this->postJson("/api/pickup/branches/{$branch->id}/verify", ['code' => $code])->assertOk();
        $this->postJson("/api/pickup/branches/{$branch->id}/orders/{$order}/payment")->assertOk();
        $this->postJson("/api/pickup/branches/{$branch->id}/orders/{$order}/handover", ['code' => $code])->assertOk();
        $this->assertSame(Order::STATUS_COMPLETED, Order::findOrFail($order)->status);
    }

    public function test_a_visitors_own_account_can_still_change_its_name(): void
    {
        $this->actingAs(User::factory()->create())->patchJson('/api/auth/profile', ['name' => 'My own name'])->assertOk();
    }

    public function test_one_restaurant_takes_orders_at_any_hour_in_demo_mode(): void
    {
        $branch = $this->seedDemo();
        $hours = $branch->openingHours()->get();

        $this->assertCount(7, $hours);
        $this->assertTrue($hours->every(fn ($hour) => str_starts_with($hour->opens_at, '00:00') && str_starts_with($hour->closes_at, '00:00') && $hour->closes_next_day));
        foreach (['2026-12-20 00:00', '2026-12-20 04:30', '2026-12-20 23:59'] as $moment) {
            Carbon::setTestNow(Carbon::parse($moment, 'Europe/Belgrade'));
            $this->assertContains($branch->id, $this->getJson('/api/public/branches?open_now=1')->assertOk()->json('data.*.id'), $moment);
        }
    }

    public function test_demo_seeding_outside_local_needs_demo_mode(): void
    {
        config()->set('demo.enabled', false);
        $this->artisan('sofra:demo-seed')->assertFailed();
        $this->assertSame(0, User::count());
    }
}
