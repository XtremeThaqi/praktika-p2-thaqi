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
 * cover_image_url on GET /api/public/branches: the photo of the branch's first
 * orderable dish in menu order, or null; fetched with the branch rows, so the
 * number of queries does not grow with the number of branches.
 */
class PublicBranchCoverImageTest extends TestCase
{
    use RefreshDatabase;

    private function branch(string $restaurantName): Branch
    {
        $restaurant = Restaurant::factory()->create(['name' => $restaurantName]);
        $restaurant->forceFill(['status' => Restaurant::STATUS_APPROVED, 'approved_at' => now()->utc()])->save();

        return Branch::factory()->create(['restaurant_id' => $restaurant->id]);
    }

    private function category(Branch $branch, int $sortOrder, bool $active = true): MenuCategory
    {
        return MenuCategory::factory()->create(['branch_id' => $branch->id, 'sort_order' => $sortOrder, 'is_active' => $active]);
    }

    private function dish(MenuCategory $category, ?string $image, int $sortOrder = 0, bool $available = true): Product
    {
        return Product::factory()->create([
            'branch_id' => $category->branch_id,
            'menu_category_id' => $category->id,
            'sort_order' => $sortOrder,
            'is_available' => $available,
            'image_path' => $image,
        ]);
    }

    /** @return array<string, string|null> restaurant name => cover_image_url */
    private function covers(): array
    {
        $rows = $this->getJson('/api/public/branches')->assertOk()->json('data');

        return array_column(array_map(fn (array $row) => [$row['restaurant']['name'], $row['cover_image_url']], $rows), 1, 0);
    }

    public function test_cover_is_the_first_available_dish_with_a_photo_in_menu_order(): void
    {
        $branch = $this->branch('Alpha');
        $mains = $this->category($branch, 2);
        $starters = $this->category($branch, 1);
        $hidden = $this->category($branch, 0, active: false);

        $this->dish($hidden, 'products/hidden-category.jpg');               // category not shown
        $this->dish($starters, null, 0);                                    // first dish, no photo
        $this->dish($starters, 'products/sold-out.jpg', 1, available: false); // sold out
        $this->dish($starters, 'products/starter.jpg', 3);
        $this->dish($starters, 'products/starter-earlier.jpg', 2);          // earlier by sort order
        $this->dish($mains, 'products/main.jpg', 0);                        // later category

        $this->assertSame(['Alpha' => Storage::disk('public')->url('products/starter-earlier.jpg')], $this->covers());
    }

    public function test_cover_is_null_when_no_available_dish_has_a_photo(): void
    {
        $branch = $this->branch('Beta');
        $menu = $this->category($branch, 0);
        $this->dish($menu, null);
        $this->dish($menu, 'products/sold-out.jpg', 1, available: false);

        $this->assertSame(['Beta' => null], $this->covers());
    }

    public function test_query_count_does_not_grow_with_the_number_of_branches(): void
    {
        $count = function (): int {
            DB::flushQueryLog();
            DB::enableQueryLog();
            $this->getJson('/api/public/branches')->assertOk();
            DB::disableQueryLog();

            return count(DB::getQueryLog());
        };

        $first = $this->branch('One');
        $this->dish($this->category($first, 0), 'products/one.jpg');
        $withOne = $count();

        foreach (['Two', 'Three', 'Four', 'Five'] as $name) {
            $branch = $this->branch($name);
            $this->dish($this->category($branch, 0), "products/{$name}.jpg");
        }
        $withFive = $count();

        $this->assertCount(5, $this->getJson('/api/public/branches')->json('data'));
        $this->assertSame($withOne, $withFive);
    }
}
