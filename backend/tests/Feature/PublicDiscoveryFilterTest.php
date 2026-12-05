<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\BusinessCategory;
use App\Models\MenuCategory;
use App\Models\Product;
use App\Models\Restaurant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * Discovery filters: business category, city and sort, with the filter
 * options and their counts returned alongside the results.
 */
class PublicDiscoveryFilterTest extends TestCase
{
    use RefreshDatabase;

    private BusinessCategory $pizzeria;

    private BusinessCategory $bakery;

    private BusinessCategory $cafe;

    protected function setUp(): void
    {
        parent::setUp();

        $this->pizzeria = BusinessCategory::factory()->create(['name' => 'Pizzeria', 'slug' => 'pizzeria']);
        $this->bakery = BusinessCategory::factory()->create(['name' => 'Bakery', 'slug' => 'bakery']);
        $this->cafe = BusinessCategory::factory()->create(['name' => 'Cafe', 'slug' => 'cafe']);

        // Pizzeria: Lipjan (3 dishes) and Ferizaj (1 dish). Bakery: Lipjan (2 dishes). Cafe: Ferizaj (1 dish).
        $pizza = $this->restaurant('Alpha Pizza', $this->pizzeria);
        $this->branch($pizza, 'Qendra', 'Lipjan', 3);
        $this->branch($pizza, 'Stacioni', 'Ferizaj', 1);
        $this->branch($this->restaurant('Beta Bakery', $this->bakery), 'Qendra', 'Lipjan', 2);
        $this->branch($this->restaurant('Gamma Cafe', $this->cafe), 'Sheshi', 'Ferizaj', 1);

        // Never discoverable, so never counted or offered.
        $hidden = BusinessCategory::factory()->create(['name' => 'Dessert shop', 'slug' => 'dessert-shop']);
        $suspended = $this->branch($this->restaurant('Delta Desserts', $hidden), 'Qendra', 'Gjilan', 1);
        $suspended->forceFill(['status' => Branch::STATUS_SUSPENDED])->save();
        $this->branch(Restaurant::factory()->create(['name' => 'Pending Pizza', 'business_category_id' => $this->pizzeria->id]), 'Qendra', 'Lipjan', 1);
    }

    private function restaurant(string $name, BusinessCategory $category): Restaurant
    {
        $restaurant = Restaurant::factory()->create(['name' => $name, 'business_category_id' => $category->id]);
        $restaurant->forceFill(['status' => Restaurant::STATUS_APPROVED, 'approved_at' => now()->utc()])->save();

        return $restaurant;
    }

    private function branch(Restaurant $restaurant, string $name, string $city, int $dishes): Branch
    {
        $branch = Branch::factory()->create(['restaurant_id' => $restaurant->id, 'name' => $name, 'city' => $city]);
        $menu = MenuCategory::factory()->create(['branch_id' => $branch->id, 'is_active' => true]);
        for ($i = 0; $i < $dishes; $i++) {
            Product::factory()->create(['branch_id' => $branch->id, 'menu_category_id' => $menu->id, 'is_available' => true]);
        }

        return $branch;
    }

    /** @return list<string> "Restaurant · branch" for each result, in order. */
    private function names(TestResponse $response): array
    {
        return array_map(fn (array $row) => $row['restaurant']['name'].' · '.$row['name'], $response->json('data'));
    }

    public function test_results_carry_the_business_category(): void
    {
        $response = $this->getJson('/api/public/branches')->assertOk();

        $this->assertSame(['Alpha Pizza · Qendra', 'Alpha Pizza · Stacioni', 'Beta Bakery · Qendra', 'Gamma Cafe · Sheshi'], $this->names($response));
        $this->assertSame(['slug' => 'pizzeria', 'name' => 'Pizzeria'], $response->json('data.0.restaurant.business_category'));
        $this->assertSame(['slug' => 'bakery', 'name' => 'Bakery'], $response->json('data.2.restaurant.business_category'));
    }

    public function test_category_filter_returns_only_that_categorys_branches(): void
    {
        $this->assertSame(['Alpha Pizza · Qendra', 'Alpha Pizza · Stacioni'],
            $this->names($this->getJson('/api/public/branches?category=pizzeria')->assertOk()));
        $this->assertSame(['Beta Bakery · Qendra'],
            $this->names($this->getJson('/api/public/branches?category=bakery')->assertOk()));

        // An unknown or no longer active category is an empty result, not an error, so old links still load.
        $this->getJson('/api/public/branches?category=no-such-thing')->assertOk()->assertJsonPath('meta.total', 0);
        $this->cafe->update(['is_active' => false]);
        $this->getJson('/api/public/branches?category=cafe')->assertOk()->assertJsonPath('meta.total', 0);
    }

    public function test_city_filter_is_exact_and_combines_with_category_and_search(): void
    {
        $this->assertSame(['Alpha Pizza · Stacioni', 'Gamma Cafe · Sheshi'],
            $this->names($this->getJson('/api/public/branches?city=Ferizaj')->assertOk()));
        $this->assertSame(['Alpha Pizza · Stacioni'],
            $this->names($this->getJson('/api/public/branches?city=Ferizaj&category=pizzeria')->assertOk()));
        $this->assertSame(['Beta Bakery · Qendra'],
            $this->names($this->getJson('/api/public/branches?city=Lipjan&search=Beta')->assertOk()));
        $this->getJson('/api/public/branches?city=Ferizaj&category=bakery')->assertOk()->assertJsonPath('meta.total', 0);
        $this->getJson('/api/public/branches?city=Ferizaj%25')->assertOk()->assertJsonPath('meta.total', 0);
    }

    public function test_sort_by_dishes_puts_the_largest_menus_first_with_a_stable_tie_break(): void
    {
        $this->assertSame(['Alpha Pizza · Qendra', 'Beta Bakery · Qendra', 'Alpha Pizza · Stacioni', 'Gamma Cafe · Sheshi'],
            $this->names($this->getJson('/api/public/branches?sort=dishes')->assertOk()));
        $this->assertSame(['Alpha Pizza · Qendra', 'Alpha Pizza · Stacioni', 'Beta Bakery · Qendra', 'Gamma Cafe · Sheshi'],
            $this->names($this->getJson('/api/public/branches?sort=name')->assertOk()));

        $second = $this->getJson('/api/public/branches?sort=dishes&per_page=2&page=2')->assertOk();
        $this->assertSame(['Alpha Pizza · Stacioni', 'Gamma Cafe · Sheshi'], $this->names($second));
        $this->assertSame(4, $second->json('meta.total'));
        $this->assertSame(2, $second->json('meta.last_page'));
    }

    public function test_invalid_filter_values_are_refused(): void
    {
        $this->getJson('/api/public/branches?sort=price')->assertUnprocessable()->assertJsonValidationErrors('sort');
        $this->getJson('/api/public/branches?category=Pizza%20place')->assertUnprocessable()->assertJsonValidationErrors('category');
        $this->getJson('/api/public/branches?city='.str_repeat('a', 121))->assertUnprocessable()->assertJsonValidationErrors('city');
    }

    public function test_filter_options_list_discoverable_choices_counted_under_the_other_filters(): void
    {
        $all = $this->getJson('/api/public/branches')->assertOk();
        $this->assertSame([
            ['slug' => 'bakery', 'name' => 'Bakery', 'count' => 1],
            ['slug' => 'cafe', 'name' => 'Cafe', 'count' => 1],
            ['slug' => 'pizzeria', 'name' => 'Pizzeria', 'count' => 2],
        ], $all->json('meta.filters.categories'));
        $this->assertSame([
            ['name' => 'Ferizaj', 'count' => 2],
            ['name' => 'Lipjan', 'count' => 2],
        ], $all->json('meta.filters.cities'));

        // In Ferizaj there's no bakery, but Bakery stays offered with 0 so the list doesn't jump.
        // The category counts follow the city; the city counts follow the category.
        $filtered = $this->getJson('/api/public/branches?city=Ferizaj&category=pizzeria')->assertOk();
        $this->assertSame([
            ['slug' => 'bakery', 'name' => 'Bakery', 'count' => 0],
            ['slug' => 'cafe', 'name' => 'Cafe', 'count' => 1],
            ['slug' => 'pizzeria', 'name' => 'Pizzeria', 'count' => 1],
        ], $filtered->json('meta.filters.categories'));
        $this->assertSame([
            ['name' => 'Ferizaj', 'count' => 1],
            ['name' => 'Lipjan', 'count' => 1],
        ], $filtered->json('meta.filters.cities'));

        // Search narrows the counts too.
        $searched = $this->getJson('/api/public/branches?search=Gamma')->assertOk();
        $this->assertSame([0, 1, 0], array_column($searched->json('meta.filters.categories'), 'count'));
    }

    public function test_an_inactive_category_is_neither_offered_nor_shown_on_cards(): void
    {
        $this->cafe->update(['is_active' => false]);

        $response = $this->getJson('/api/public/branches')->assertOk();
        $this->assertSame(['bakery', 'pizzeria'], array_column($response->json('meta.filters.categories'), 'slug'));
        // The branch is still listed; it just has no category label.
        $this->assertSame('Gamma Cafe', $response->json('data.3.restaurant.name'));
        $this->assertNull($response->json('data.3.restaurant.business_category'));
    }
}
