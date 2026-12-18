<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\MenuCategory;
use App\Models\Product;
use App\Models\Restaurant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * featured on GET /api/public/branches?featured=1: the home page's dishes, one per
 * branch from the page's first four, with the restaurant list in one response.
 */
class PublicFeaturedDishesTest extends TestCase
{
    use RefreshDatabase;

    private function branch(string $restaurantName): Branch
    {
        $restaurant = Restaurant::factory()->create(['name' => $restaurantName]);
        $restaurant->forceFill(['status' => Restaurant::STATUS_APPROVED, 'approved_at' => now()->utc()])->save();

        return Branch::factory()->create(['restaurant_id' => $restaurant->id]);
    }

    private function dish(Branch $branch, ?string $image, int $sortOrder = 0, bool $available = true, ?MenuCategory $category = null): Product
    {
        $category ??= MenuCategory::factory()->create(['branch_id' => $branch->id, 'name' => 'Mains', 'sort_order' => 0]);

        return Product::factory()->create([
            'branch_id' => $branch->id,
            'menu_category_id' => $category->id,
            'sort_order' => $sortOrder,
            'is_available' => $available,
            'image_path' => $image,
        ]);
    }

    /** @return list<int> the featured product ids, in order */
    private function featuredIds(): array
    {
        return array_column($this->getJson('/api/public/branches?featured=1&per_page=6')->assertOk()->json('featured.*.product'), 'id');
    }

    public function test_featured_dishes_come_only_when_asked_for(): void
    {
        $this->dish($this->branch('Alpha'), null);

        $this->getJson('/api/public/branches')->assertOk()->assertJsonMissingPath('featured');
        $this->getJson('/api/public/branches?featured=1')->assertOk()->assertJsonCount(1, 'featured');
    }

    public function test_a_dish_with_a_photo_leads_even_when_the_first_branch_has_none(): void
    {
        $alpha = $this->branch('Alpha');
        $first = $this->dish($alpha, null, 0);
        $this->dish($alpha, null, 1);
        $beta = $this->branch('Beta');
        $category = MenuCategory::factory()->create(['branch_id' => $beta->id, 'name' => 'Sides']);
        $this->dish($beta, null, 0, category: $category);
        $fries = $this->dish($beta, 'products/fries.jpg', 1, category: $category);
        $croissant = $this->dish($this->branch('Gamma'), 'products/croissant.jpg');

        $this->assertSame([$fries->id, $croissant->id, $first->id], $this->featuredIds());
        $this->getJson('/api/public/branches?featured=1')
            ->assertJsonPath('featured.0.branch_id', $beta->id)
            ->assertJsonPath('featured.0.category.name', 'Sides')
            ->assertJsonPath('featured.0.product.image_url', Storage::disk('public')->url('products/fries.jpg'));
    }

    public function test_sold_out_dishes_are_never_featured(): void
    {
        $alpha = $this->branch('Alpha');
        $category = MenuCategory::factory()->create(['branch_id' => $alpha->id]);
        $this->dish($alpha, 'products/sold-out.jpg', 0, available: false, category: $category);
        $orderable = $this->dish($alpha, null, 1, category: $category);

        $this->assertSame([$orderable->id], $this->featuredIds());
    }

    public function test_at_most_four_dishes_in_one_query_without_photos_in_list_order(): void
    {
        $ids = [];
        foreach (['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon'] as $name) {
            $ids[$name] = $this->dish($this->branch($name), null)->id;
        }

        DB::flushQueryLog();
        DB::enableQueryLog();
        $featured = $this->featuredIds();
        $withFeatured = count(DB::getQueryLog());
        DB::flushQueryLog();
        $this->getJson('/api/public/branches?per_page=6')->assertOk();
        $without = count(DB::getQueryLog());
        DB::disableQueryLog();

        $this->assertSame([$ids['Alpha'], $ids['Beta'], $ids['Delta'], $ids['Epsilon']], $featured);
        $this->assertSame($without + 1, $withFeatured);
    }
}
