<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\MenuCategory;
use App\Models\OptionChoice;
use App\Models\OptionGroup;
use App\Models\Product;
use App\Models\ProductOptionGroup;
use App\Models\Restaurant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Tests\TestCase;

/**
 * Public discovery search by dish name: GET /api/public/branches?search=...
 */
class PublicDishSearchTest extends TestCase
{
    use RefreshDatabase;

    private function approvedRestaurant(string $name): Restaurant
    {
        $restaurant = Restaurant::factory()->create(['name' => $name]);
        $restaurant->forceFill([
            'status' => Restaurant::STATUS_APPROVED,
            'approved_at' => now()->utc(),
        ])->save();

        return $restaurant;
    }

    private function branch(Restaurant $restaurant, string $name, string $slug, string $city = 'Lipjan'): Branch
    {
        $branch = Branch::factory()->create([
            'restaurant_id' => $restaurant->id,
            'name' => $name,
            'slug' => $slug,
        ]);
        $branch->forceFill(['city' => $city])->save();

        return $branch;
    }

    private function category(Branch $branch, string $slug, bool $active = true): MenuCategory
    {
        return MenuCategory::factory()->create([
            'branch_id' => $branch->id,
            'name' => 'Menu '.$slug,
            'slug' => $slug,
            'is_active' => $active,
        ]);
    }

    private function product(Branch $branch, MenuCategory $category, string $name, string $slug, array $attributes = []): Product
    {
        return Product::factory()->create(array_merge([
            'branch_id' => $branch->id,
            'menu_category_id' => $category->id,
            'name' => $name,
            'slug' => $slug,
        ], $attributes));
    }

    /** @return list<array{0: string, 1: string}> */
    private function names(string $query): array
    {
        $response = $this->getJson('/api/public/branches?'.$query)->assertOk();

        return array_map(
            fn (array $branch) => [$branch['restaurant']['name'], $branch['name']],
            $response->json('data')
        );
    }

    private function search(string $term): array
    {
        return $this->names('search='.rawurlencode($term));
    }

    public function test_a_branch_matches_by_available_dish_name(): void
    {
        $furra = $this->approvedRestaurant('Furra Drita');
        $qendra = $this->branch($furra, 'Qendër', 'qendra');
        $this->product($qendra, $this->category($qendra, 'pastries'), 'Byrek me spinaq', 'byrek-me-spinaq');

        $kafe = $this->approvedRestaurant('Kafe Panorama');
        $stacion = $this->branch($kafe, 'Stacion', 'stacion');
        $this->product($stacion, $this->category($stacion, 'drinks'), 'Espresso', 'espresso');

        $this->assertSame([['Furra Drita', 'Qendër']], $this->search('Byrek'));
        $this->assertSame([['Furra Drita', 'Qendër']], $this->search('spinaq'));
        $this->assertSame([['Kafe Panorama', 'Stacion']], $this->search('espresso'));

        // The response shape (with the hours added for open now) still reports only orderable dishes.
        $response = $this->getJson('/api/public/branches?search=Byrek')->assertOk();
        $this->assertSame(
            ['id', 'name', 'slug', 'address_line_1', 'city', 'restaurant', 'available_products_count', 'cover_image_url', 'timezone', 'opening_hours', 'open_now'],
            array_keys($response->json('data.0'))
        );
        $this->assertSame(1, $response->json('data.0.available_products_count'));

        // Restaurant, branch and city search keep working alongside dish names.
        $this->assertSame([['Kafe Panorama', 'Stacion']], $this->search('Panorama'));
        $this->assertSame([['Kafe Panorama', 'Stacion']], $this->search('Stacion'));
        $this->assertSame([], $this->search('Pizza'));
    }

    public function test_unavailable_inactive_and_unserviceable_dishes_do_not_match(): void
    {
        $restaurant = $this->approvedRestaurant('Kuzhina Lisi');

        $soldOut = $this->branch($restaurant, 'Sold out', 'sold-out');
        $soldOutCategory = $this->category($soldOut, 'sold-out-menu');
        $this->product($soldOut, $soldOutCategory, 'Tavë kosi', 'tave-kosi', ['is_available' => false]);
        $this->product($soldOut, $soldOutCategory, 'Bread', 'bread');

        $hiddenMenu = $this->branch($restaurant, 'Hidden menu', 'hidden-menu');
        $this->product($hiddenMenu, $this->category($hiddenMenu, 'hidden', false), 'Tavë kosi', 'tave-kosi');
        $this->product($hiddenMenu, $this->category($hiddenMenu, 'visible'), 'Salad', 'salad');

        $unserviceable = $this->branch($restaurant, 'Unserviceable', 'unserviceable');
        $unserviceableCategory = $this->category($unserviceable, 'unserviceable-menu');
        $dish = $this->product($unserviceable, $unserviceableCategory, 'Tavë kosi', 'tave-kosi');
        $this->product($unserviceable, $unserviceableCategory, 'Soup', 'soup');
        $group = OptionGroup::factory()->create(['branch_id' => $unserviceable->id, 'name' => 'Side', 'slug' => 'side', 'is_active' => false]);
        OptionChoice::factory()->create(['option_group_id' => $group->id, 'name' => 'Rice', 'slug' => 'rice']);
        ProductOptionGroup::create([
            'branch_id' => $unserviceable->id,
            'product_id' => $dish->id,
            'option_group_id' => $group->id,
            'min_selections' => 1,
            'max_selections' => 1,
            'sort_order' => 0,
        ]);

        $suspended = $this->branch($restaurant, 'Suspended', 'suspended');
        $suspended->forceFill(['status' => Branch::STATUS_SUSPENDED])->save();
        $this->product($suspended, $this->category($suspended, 'suspended-menu'), 'Tavë kosi', 'tave-kosi');

        $pending = Restaurant::factory()->create(['name' => 'Pending Kitchen']);
        $pendingBranch = $this->branch($pending, 'Pending', 'pending');
        $this->product($pendingBranch, $this->category($pendingBranch, 'pending-menu'), 'Tavë kosi', 'tave-kosi');

        // Every branch above is listed by default only through its other dishes, and none matches the dish name.
        $this->assertSame([], $this->search('Tavë kosi'));
        $this->assertSame([], $this->search('kosi'));
        $this->assertCount(3, $this->names('per_page=24'));

        // Once the dish is available in an active category, the branch matches.
        Product::query()->where('branch_id', $soldOut->id)->where('slug', 'tave-kosi')->update(['is_available' => true]);
        $this->assertSame([['Kuzhina Lisi', 'Sold out']], $this->search('kosi'));
    }

    public function test_a_branch_with_several_matching_dishes_is_listed_once(): void
    {
        $restaurant = $this->approvedRestaurant('Pizzeria Ardhi');
        $qendra = $this->branch($restaurant, 'Qendër', 'qendra');
        $pizzas = $this->category($qendra, 'pizzas');
        $specials = $this->category($qendra, 'specials');
        $this->product($qendra, $pizzas, 'Pizza Margherita', 'pizza-margherita');
        $this->product($qendra, $pizzas, 'Pizza Pepperoni', 'pizza-pepperoni');
        $this->product($qendra, $specials, 'Pizza e shtëpisë', 'pizza-e-shtepise');

        $other = $this->approvedRestaurant('Burger Bar');
        $stacion = $this->branch($other, 'Stacion', 'stacion');
        $this->product($stacion, $this->category($stacion, 'mains'), 'Pizza burger', 'pizza-burger');

        $response = $this->getJson('/api/public/branches?search=pizza')->assertOk();
        $this->assertSame(2, $response->json('meta.total'));
        $this->assertSame(
            [['Burger Bar', 'Stacion'], ['Pizzeria Ardhi', 'Qendër']],
            array_map(fn (array $branch) => [$branch['restaurant']['name'], $branch['name']], $response->json('data'))
        );
        // The dish count is every available dish, not the number of matches.
        $this->assertSame(3, $response->json('data.1.available_products_count'));

        // Matching both the restaurant name and several dishes still lists the branch once.
        $this->assertSame([['Pizzeria Ardhi', 'Qendër']], $this->search('Pizzeria'));
    }

    public function test_pagination_totals_stay_correct_for_dish_search(): void
    {
        foreach (['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon'] as $index => $name) {
            $restaurant = $this->approvedRestaurant($name.' Kitchen');
            $branch = $this->branch($restaurant, 'Main', 'main-'.$index);
            $category = $this->category($branch, 'menu-'.$index);
            // Two matching dishes per branch, so a join that duplicated rows would inflate the totals.
            $this->product($branch, $category, 'Qebapa plate', 'qebapa-plate');
            $this->product($branch, $category, 'Qebapa wrap', 'qebapa-wrap');
        }
        $noMatch = $this->approvedRestaurant('Zeta Kitchen');
        $zeta = $this->branch($noMatch, 'Main', 'main-zeta');
        $this->product($zeta, $this->category($zeta, 'menu-zeta'), 'Salad', 'salad');

        $pages = [];
        foreach ([1, 2, 3] as $page) {
            $response = $this->getJson("/api/public/branches?search=qebapa&per_page=2&page={$page}")->assertOk();
            $this->assertSame(5, $response->json('meta.total'));
            $this->assertSame(3, $response->json('meta.last_page'));
            $this->assertSame($page, $response->json('meta.current_page'));
            $pages[] = array_map(fn (array $branch) => $branch['restaurant']['name'], $response->json('data'));
        }

        $this->assertSame(
            [['Alpha Kitchen', 'Beta Kitchen'], ['Delta Kitchen', 'Epsilon Kitchen'], ['Gamma Kitchen']],
            $pages
        );

        $beyond = $this->getJson('/api/public/branches?search=qebapa&per_page=2&page=4')->assertOk();
        $this->assertSame(5, $beyond->json('meta.total'));
        $beyond->assertJsonCount(0, 'data');
    }

    public function test_like_wildcards_in_the_search_are_escaped(): void
    {
        $restaurant = $this->approvedRestaurant('Ëmbëltore Çeliku');
        $branch = $this->branch($restaurant, 'Qendër', 'qendra');
        $category = $this->category($branch, 'sweets');
        $this->product($branch, $category, 'Baklava', 'baklava');
        $this->product($branch, $category, 'Trileqe', 'trileqe');

        $other = $this->approvedRestaurant('Kafe Panorama');
        $stacion = $this->branch($other, 'Stacion', 'stacion');
        $this->product($stacion, $this->category($stacion, 'drinks'), 'Çaj mali', 'caj-mali');

        // Bare wildcards must not turn into "match everything" or "match any one character".
        foreach (['%', '_', '%%', '__', 'B_klava', 'Bak%va', '%aklava'] as $term) {
            $this->assertSame([], $this->search($term), "Search for '{$term}' should not match.");
        }

        // Ordinary terms, including Albanian letters, still match.
        $this->assertSame([['Ëmbëltore Çeliku', 'Qendër']], $this->search('aklav'));
        $this->assertSame([['Kafe Panorama', 'Stacion']], $this->search('Çaj'));
    }

    public function test_literal_percent_and_underscore_in_dish_names_match_on_mysql(): void
    {
        if (DB::connection()->getDriverName() !== 'mysql') {
            // SQLite's LIKE has no default escape character, so a backslash-escaped
            // literal only matches on MySQL/MariaDB. The negative cases above run everywhere.
            $this->markTestSkipped('Requires the MariaDB/MySQL phpunit configuration.');
        }

        $restaurant = $this->approvedRestaurant('Kafe Panorama');
        $branch = $this->branch($restaurant, 'Stacion', 'stacion');
        $category = $this->category($branch, 'drinks');
        $this->product($branch, $category, 'Lëng 100% portokalli', 'leng-portokalli');
        $this->product($branch, $category, 'Combo_1', 'combo-1');

        $other = $this->approvedRestaurant('Furra Drita');
        $qendra = $this->branch($other, 'Qendër', 'qendra');
        $qendraCategory = $this->category($qendra, 'pastries');
        $this->product($qendra, $qendraCategory, 'Lëng 1000 portokalli', 'leng-1000');
        $this->product($qendra, $qendraCategory, 'ComboX1', 'combo-x1');

        $this->assertSame([['Kafe Panorama', 'Stacion']], $this->search('100%'));
        $this->assertSame([['Kafe Panorama', 'Stacion']], $this->search('Combo_1'));
    }
}
