<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Branch;
use App\Models\BusinessCategory;
use App\Models\Restaurant;
use App\Models\StaffMembership;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class BusinessCategoryManagementTest extends TestCase
{
    use RefreshDatabase;

    private function admin(): User
    {
        $user = User::factory()->create();
        $user->forceFill(['is_platform_admin' => true])->save();

        return $user;
    }

    public function test_an_administrator_lists_every_category_with_its_restaurant_count(): void
    {
        $bakery = BusinessCategory::factory()->create(['name' => 'Bakery', 'slug' => 'bakery']);
        BusinessCategory::factory()->create(['name' => 'Archived', 'slug' => 'archived', 'is_active' => false]);
        BusinessCategory::factory()->create(['name' => 'Cafe', 'slug' => 'cafe']);
        Restaurant::factory()->count(2)->create(['business_category_id' => $bakery->id]);

        $data = $this->actingAs($this->admin())->getJson('/api/admin/categories')->assertOk()->json('data');

        $this->assertSame(['Bakery', 'Cafe', 'Archived'], array_column($data, 'name'), 'Active first, then by name.');
        $this->assertSame(['id', 'name', 'slug', 'description', 'is_active', 'restaurants_count'], array_keys($data[0]));
        $this->assertSame(2, $data[0]['restaurants_count']);
        $this->assertFalse($data[2]['is_active']);
    }

    public function test_an_administrator_creates_a_category_with_an_audit_entry(): void
    {
        $admin = $this->admin();

        $this->actingAs($admin)->postJson('/api/admin/categories', ['name' => '  Grill house ', 'slug' => 'grill-house', 'description' => ' Charcoal grills. '])
            ->assertCreated()
            ->assertJsonPath('data.name', 'Grill house')
            ->assertJsonPath('data.description', 'Charcoal grills.')
            ->assertJsonPath('data.is_active', true)
            ->assertJsonPath('data.restaurants_count', 0);

        $audit = AuditLog::sole();
        $this->assertSame('business_category_created', $audit->action);
        $this->assertSame($admin->id, $audit->actor_user_id);
        $this->assertSame('grill-house', $audit->after_state['slug']);

        // The new category is offered to restaurant forms straight away.
        $this->actingAs($admin)->getJson('/api/admin/business-categories')->assertOk()->assertJsonFragment(['slug' => 'grill-house']);
    }

    public function test_invalid_duplicate_and_extra_fields_are_refused(): void
    {
        $admin = $this->admin();
        BusinessCategory::factory()->create(['name' => 'Bakery', 'slug' => 'bakery']);

        $this->actingAs($admin)->postJson('/api/admin/categories', ['name' => 'Bakery', 'slug' => 'bakery'])
            ->assertUnprocessable()->assertJsonValidationErrors(['name', 'slug']);
        $this->actingAs($admin)->postJson('/api/admin/categories', ['name' => 'Bad slug', 'slug' => 'Bad Slug'])
            ->assertUnprocessable()->assertJsonValidationErrors(['slug']);
        $this->actingAs($admin)->postJson('/api/admin/categories', ['name' => 'X', 'slug' => 'x'])
            ->assertUnprocessable()->assertJsonValidationErrors(['name']);
        $this->actingAs($admin)->postJson('/api/admin/categories', ['name' => 'Hidden', 'slug' => 'hidden', 'is_active' => false])
            ->assertUnprocessable()->assertJsonValidationErrors(['is_active']);
        $this->actingAs($admin)->postJson('/api/admin/categories', ['name' => 'Grill', 'slug' => 'grill', 'id' => 99])
            ->assertUnprocessable()->assertJsonValidationErrors(['request']);

        $this->assertDatabaseCount('business_categories', 1);
        $this->assertDatabaseCount('audit_logs', 0);
    }

    public function test_renaming_and_deactivating_are_audited_and_restaurants_keep_their_category(): void
    {
        $admin = $this->admin();
        $category = BusinessCategory::factory()->create(['name' => 'Pizzeria', 'slug' => 'pizzeria']);
        $restaurant = Restaurant::factory()->create(['business_category_id' => $category->id]);

        $this->actingAs($admin)->patchJson("/api/admin/categories/{$category->id}", ['name' => 'Pizza place'])
            ->assertOk()->assertJsonPath('data.name', 'Pizza place')->assertJsonPath('data.restaurants_count', 1);
        $this->actingAs($admin)->patchJson("/api/admin/categories/{$category->id}", ['is_active' => false])
            ->assertOk()->assertJsonPath('data.is_active', false);
        // Saving without a change writes no audit entry.
        $this->actingAs($admin)->patchJson("/api/admin/categories/{$category->id}", ['is_active' => false])->assertOk();

        $this->assertSame(['business_category_updated', 'business_category_deactivated'], AuditLog::orderBy('id')->pluck('action')->all());
        $this->assertSame('Pizzeria', AuditLog::orderBy('id')->first()->before_state['name']);
        $this->assertSame($category->id, $restaurant->fresh()->business_category_id);

        // Inactive: not offered to restaurant forms, and new restaurants cannot use it.
        $this->actingAs($admin)->getJson('/api/admin/business-categories')->assertOk()->assertJsonMissing(['slug' => 'pizzeria']);
        $this->actingAs($admin)->postJson('/api/admin/restaurants', ['business_category_id' => $category->id, 'name' => 'New', 'slug' => 'new'])
            ->assertUnprocessable()->assertJsonValidationErrors(['business_category_id']);

        $this->actingAs($admin)->patchJson("/api/admin/categories/{$category->id}", ['is_active' => true])->assertOk();
        $this->assertSame('business_category_reactivated', AuditLog::latest('id')->first()->action);
    }

    public function test_managers_staff_customers_and_guests_cannot_reach_category_maintenance(): void
    {
        $category = BusinessCategory::factory()->create(['name' => 'Bakery', 'slug' => 'bakery']);
        $branch = Branch::factory()->create();
        $manager = User::factory()->create();
        StaffMembership::factory()->create(['user_id' => $manager->id, 'branch_id' => $branch->id, 'role' => 'manager', 'is_active' => true]);
        $customer = User::factory()->create();

        foreach ([$manager, $customer] as $user) {
            $this->actingAs($user)->getJson('/api/admin/categories')->assertForbidden();
            $this->actingAs($user)->postJson('/api/admin/categories', ['name' => 'Grill', 'slug' => 'grill'])->assertForbidden();
            $this->actingAs($user)->patchJson("/api/admin/categories/{$category->id}", ['is_active' => false])->assertForbidden();
        }
        auth()->forgetGuards();
        $this->getJson('/api/admin/categories')->assertUnauthorized();

        $this->assertTrue($category->fresh()->is_active);
        $this->assertDatabaseMissing('business_categories', ['slug' => 'grill']);
        $this->assertDatabaseCount('audit_logs', 0);
    }
}
