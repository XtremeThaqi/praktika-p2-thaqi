<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\BusinessCategory;
use App\Models\Restaurant;
use App\Models\StaffMembership;
use App\Models\User;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class DatabaseArchitectureTest extends TestCase
{
    use RefreshDatabase;

    public function test_categories_and_restaurants_have_their_expected_relationship(): void
    {
        $category = BusinessCategory::factory()->create(['name' => 'Pizzeria']);
        $restaurant = Restaurant::factory()->create(['business_category_id' => $category->id]);

        $this->assertSame('Pizzeria', $restaurant->businessCategory->name);
        $this->assertTrue($category->restaurants->contains($restaurant));
        $this->assertSame(Restaurant::STATUS_PENDING, $restaurant->status);
        $this->assertNull($restaurant->approved_at);
    }

    public function test_restaurant_can_have_multiple_branches_with_scoped_slugs(): void
    {
        $restaurant = Restaurant::factory()->create();
        $center = Branch::factory()->create(['restaurant_id' => $restaurant->id, 'slug' => 'center']);
        $north = Branch::factory()->create(['restaurant_id' => $restaurant->id, 'slug' => 'north']);
        $otherRestaurant = Restaurant::factory()->create();
        Branch::factory()->create(['restaurant_id' => $otherRestaurant->id, 'slug' => 'center']);

        $loaded = Restaurant::with('branches')->findOrFail($restaurant->id);
        $this->assertCount(2, $loaded->branches);
        $this->assertTrue($loaded->branches->contains($center));
        $this->assertSame($restaurant->id, $north->restaurant->id);
        $this->assertSame(Branch::STATUS_ACTIVE, $center->status);
        $this->assertSame('Europe/Belgrade', $center->timezone);
    }

    public function test_one_user_can_hold_different_staff_roles_in_multiple_branches(): void
    {
        $user = User::factory()->create();
        $first = Branch::factory()->create();
        $second = Branch::factory()->create();
        $manager = StaffMembership::factory()->create([
            'user_id' => $user->id, 'branch_id' => $first->id, 'role' => StaffMembership::ROLE_MANAGER,
        ]);
        StaffMembership::factory()->create([
            'user_id' => $user->id, 'branch_id' => $second->id, 'role' => StaffMembership::ROLE_PICKUP,
        ]);

        $loaded = User::with(['branches', 'staffMemberships.branch'])->findOrFail($user->id);
        $this->assertCount(2, $loaded->branches);
        $this->assertCount(2, $loaded->staffMemberships);
        $this->assertSame(StaffMembership::ROLE_MANAGER, $loaded->branches->firstWhere('id', $first->id)->pivot->role);
        $this->assertSame($user->id, $manager->user->id);
        $this->assertSame($first->id, $manager->branch->id);
        $this->assertTrue($first->staffMembers()->whereKey($user->id)->exists());
    }

    public function test_platform_admin_flag_defaults_to_false_and_is_not_mass_assignable(): void
    {
        $user = User::factory()->create();

        $this->assertFalse($user->is_platform_admin);
        $this->assertFalse($user->isFillable('is_platform_admin'));

        $user->forceFill(['is_platform_admin' => true])->save();
        $this->assertTrue($user->fresh()->is_platform_admin);
    }

    public function test_restaurant_approval_record_can_reference_a_platform_administrator(): void
    {
        $administrator = User::factory()->create();
        $administrator->forceFill(['is_platform_admin' => true])->save();
        $restaurant = Restaurant::factory()->create();
        $restaurant->status = Restaurant::STATUS_APPROVED;
        $restaurant->approved_by = $administrator->id;
        $restaurant->approved_at = now()->utc();
        $restaurant->save();

        $this->assertSame($administrator->id, $restaurant->fresh()->approver->id);
        $this->assertSame(Restaurant::STATUS_APPROVED, $restaurant->fresh()->status);
        $this->assertNotNull($restaurant->fresh()->approved_at);
    }

    public function test_category_slug_must_be_unique(): void
    {
        BusinessCategory::factory()->create(['slug' => 'pizzeria']);

        $this->expectException(QueryException::class);
        BusinessCategory::factory()->create(['slug' => 'pizzeria']);
    }

    public function test_restaurant_slug_must_be_unique(): void
    {
        Restaurant::factory()->create(['slug' => 'demo-restaurant']);

        $this->expectException(QueryException::class);
        Restaurant::factory()->create(['slug' => 'demo-restaurant']);
    }

    public function test_branch_slug_must_be_unique_within_a_restaurant(): void
    {
        $restaurant = Restaurant::factory()->create();
        Branch::factory()->create(['restaurant_id' => $restaurant->id, 'slug' => 'center']);

        $this->expectException(QueryException::class);
        Branch::factory()->create(['restaurant_id' => $restaurant->id, 'slug' => 'center']);
    }

    public function test_duplicate_user_branch_memberships_are_rejected(): void
    {
        $membership = StaffMembership::factory()->create();

        $this->expectException(QueryException::class);
        StaffMembership::factory()->create([
            'user_id' => $membership->user_id,
            'branch_id' => $membership->branch_id,
            'role' => StaffMembership::ROLE_MANAGER,
        ]);
    }

    public function test_invalid_category_foreign_key_is_rejected(): void
    {
        $this->expectException(QueryException::class);
        Restaurant::factory()->create(['business_category_id' => 999999]);
    }

    public function test_invalid_staff_user_foreign_key_is_rejected(): void
    {
        $branch = Branch::factory()->create();

        $this->expectException(QueryException::class);
        StaffMembership::factory()->create(['branch_id' => $branch->id, 'user_id' => 999999]);
    }

    public function test_invalid_branch_restaurant_foreign_key_is_rejected(): void
    {
        $this->expectException(QueryException::class);
        Branch::factory()->create(['restaurant_id' => 999999]);
    }

    public function test_invalid_staff_branch_foreign_key_is_rejected(): void
    {
        $user = User::factory()->create();

        $this->expectException(QueryException::class);
        StaffMembership::factory()->create(['user_id' => $user->id, 'branch_id' => 999999]);
    }

    public function test_parent_records_cannot_be_deleted_while_referenced(): void
    {
        $category = BusinessCategory::factory()->create();
        $restaurant = Restaurant::factory()->create(['business_category_id' => $category->id]);
        $branch = Branch::factory()->create(['restaurant_id' => $restaurant->id]);
        StaffMembership::factory()->create(['branch_id' => $branch->id]);

        foreach ([$category, $restaurant, $branch] as $parent) {
            try {
                $parent->delete();
                $this->fail('A referenced parent was deleted.');
            } catch (QueryException) {
                $this->assertDatabaseHas($parent->getTable(), ['id' => $parent->id]);
            }
        }
    }

    public function test_foundation_seeder_is_repeatable_and_uses_fictional_data(): void
    {
        $this->artisan('db:seed')->assertSuccessful();
        $this->artisan('db:seed')->assertSuccessful();

        $this->assertDatabaseCount('business_categories', 6);
        $this->assertDatabaseCount('restaurants', 5);
        $this->assertDatabaseCount('branches', 7);
        // Five staff and customer accounts plus the demo administrator.
        $this->assertDatabaseCount('users', 6);
        $this->assertSame(['admin@demo.sofra.invalid'], User::where('is_platform_admin', true)->pluck('email')->all());
        $this->assertDatabaseCount('staff_memberships', 14);
        $this->assertSame(5, Restaurant::where('status', Restaurant::STATUS_APPROVED)->count());
        $this->assertSame(2, Restaurant::where('slug', 'demo-pizzeria-ardhi')->firstOrFail()->branches()->count());
        $this->assertSame(6, User::where('email', 'manager@demo.sofra.invalid')->firstOrFail()->branches()->count());
    }
}
