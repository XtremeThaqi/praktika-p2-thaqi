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
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class PublicMenuTest extends TestCase
{
    use RefreshDatabase;

    private function approvedRestaurant(string $name = 'Sofra Kitchen'): Restaurant
    {
        $restaurant = Restaurant::factory()->create(['name' => $name]);
        $restaurant->forceFill([
            'status' => Restaurant::STATUS_APPROVED,
            'approved_at' => now()->utc(),
        ])->save();

        return $restaurant;
    }

    private function branch(Restaurant $restaurant, string $name = 'Central', string $slug = 'central'): Branch
    {
        return Branch::factory()->create([
            'restaurant_id' => $restaurant->id,
            'name' => $name,
            'slug' => $slug,
        ]);
    }

    private function category(Branch $branch, string $name, string $slug, int $sort = 0, bool $active = true): MenuCategory
    {
        return MenuCategory::factory()->create([
            'branch_id' => $branch->id,
            'name' => $name,
            'slug' => $slug,
            'sort_order' => $sort,
            'is_active' => $active,
        ]);
    }

    private function product(Branch $branch, MenuCategory $category, string $name, string $slug, int $sort = 0, array $attributes = []): Product
    {
        return Product::factory()->create(array_merge([
            'branch_id' => $branch->id,
            'menu_category_id' => $category->id,
            'name' => $name,
            'slug' => $slug,
            'sort_order' => $sort,
        ], $attributes));
    }

    private function assignment(Product $product, OptionGroup $group, int $min, int $max, int $sort = 0): ProductOptionGroup
    {
        return ProductOptionGroup::create([
            'branch_id' => $product->branch_id,
            'product_id' => $product->id,
            'option_group_id' => $group->id,
            'min_selections' => $min,
            'max_selections' => $max,
            'sort_order' => $sort,
        ]);
    }

    private function choice(OptionGroup $group, string $name, string $slug, int $delta, int $sort = 0, bool $available = true): OptionChoice
    {
        return OptionChoice::factory()->create([
            'option_group_id' => $group->id,
            'name' => $name,
            'slug' => $slug,
            'price_delta_cents' => $delta,
            'sort_order' => $sort,
            'is_available' => $available,
        ]);
    }

    public function test_public_menu_is_unauthenticated_ordered_and_exposes_only_customer_fields(): void
    {
        Storage::fake('public');
        $restaurant = $this->approvedRestaurant('Arberia');
        $restaurant->update(['description' => 'A published restaurant description.']);
        $branch = $this->branch($restaurant, 'Qendra', 'qendra');
        $branch->forceFill([
            'address_line_1' => 'Main Street 10',
            'city' => 'Lipjan',
            'contact_phone' => '+383 44 000 000',
        ])->save();
        $branch->openingHours()->create(['weekday' => 1, 'opens_at' => '09:00', 'closes_at' => '22:00', 'closes_next_day' => false]);

        $mains = $this->category($branch, 'Mains', 'mains', 1);
        $desserts = $this->category($branch, 'Desserts', 'desserts', 20);
        $second = $this->product($branch, $mains, 'Second dish', 'second-dish', 20, ['price_cents' => 900]);
        $first = $this->product($branch, $mains, 'First dish', 'first-dish', 5, [
            'description' => 'A real description.',
            'ingredients' => 'Flour, tomato',
            'allergens' => 'Wheat',
            'price_cents' => 1250,
            'prep_minutes' => 18,
            'image_path' => 'menus/1/1/first.jpg',
        ]);
        $this->product($branch, $desserts, 'Dessert', 'dessert', 2, ['price_cents' => 450]);

        $size = OptionGroup::factory()->create([
            'branch_id' => $branch->id,
            'name' => 'Size',
            'slug' => 'size',
            'description' => 'Choose one size.',
        ]);
        $large = $this->choice($size, 'Large', 'large', 250, 2);
        $small = $this->choice($size, 'Small', 'small', -100, 1);
        $this->choice($size, 'Hidden', 'hidden', 0, 3, false);
        $this->assignment($first, $size, 1, 1);

        $response = $this->getJson("/api/public/branches/{$branch->id}/menu")
            ->assertOk()
            ->assertJsonPath('data.restaurant.name', 'Arberia')
            ->assertJsonPath('data.branch.name', 'Qendra')
            ->assertJsonPath('data.branch.opening_hours.0.opens_at', '09:00');

        $data = $response->json('data');
        $this->assertSame(['id', 'name', 'slug', 'description', 'branches'], array_keys($data['restaurant']));
        $this->assertSame(
            ['id', 'name', 'slug', 'address_line_1', 'address_line_2', 'city', 'postal_code', 'contact_phone', 'timezone', 'opening_hours', 'advance_booking_days'],
            array_keys($data['branch'])
        );
        $this->assertSame($branch->advance_booking_days, $data['branch']['advance_booking_days']);
        $this->assertSame([$mains->id, $desserts->id], array_column($data['categories'], 'id'));
        $this->assertSame(['first-dish', 'second-dish'], array_column($data['categories'][0]['products'], 'slug'));
        $this->assertSame(1250, $data['categories'][0]['products'][0]['price_cents']);
        $this->assertTrue(is_int($data['categories'][0]['products'][0]['price_cents']));
        $this->assertStringEndsWith('/storage/menus/1/1/first.jpg', $data['categories'][0]['products'][0]['image_url']);
        $this->assertNull($data['categories'][0]['products'][1]['image_url']);

        $product = $data['categories'][0]['products'][0];
        $this->assertSame(['id', 'name', 'slug', 'description', 'ingredients', 'allergens', 'price_cents', 'prep_minutes', 'image_url', 'is_available', 'groups'], array_keys($product));
        $this->assertTrue($product['is_available']);
        $this->assertArrayNotHasKey('image_path', $product);
        $this->assertArrayNotHasKey('branch_id', $product);
        $this->assertArrayNotHasKey('station_id', $product);

        $group = $product['groups'][0];
        $this->assertSame(['id', 'name', 'slug', 'description', 'min_selections', 'max_selections', 'choices'], array_keys($group));
        $this->assertSame(1, $group['min_selections']);
        $this->assertSame(1, $group['max_selections']);
        $this->assertSame([$small->id, $large->id], array_column($group['choices'], 'id'));
        $this->assertSame(['id', 'name', 'slug', 'price_delta_cents'], array_keys($group['choices'][0]));
        $this->assertSame(-100, $group['choices'][0]['price_delta_cents']);
        $this->assertSame(250, $group['choices'][1]['price_delta_cents']);
        $this->assertSame(['id', 'name', 'slug', 'description', 'products'], array_keys($data['categories'][0]));
        $this->assertSame(900, $second->fresh()->price_cents);
    }

    public function test_public_menu_excludes_inactive_records_and_labels_sold_out_dishes(): void
    {
        $restaurant = $this->approvedRestaurant();
        $branch = $this->branch($restaurant);
        $published = $this->category($branch, 'Published', 'published', 1);
        $activeProduct = $this->product($branch, $published, 'Available dish', 'available-dish', 1);

        $optional = OptionGroup::factory()->create(['branch_id' => $branch->id, 'name' => 'Optional', 'slug' => 'optional']);
        $this->choice($optional, 'Extra', 'extra', 100);
        $this->assignment($activeProduct, $optional, 0, 2, 1);
        $zeroLimit = OptionGroup::factory()->create(['branch_id' => $branch->id, 'name' => 'Cannot pick', 'slug' => 'cannot-pick']);
        $this->choice($zeroLimit, 'Ignored', 'ignored', 0);
        $this->assignment($activeProduct, $zeroLimit, 0, 0, 2);

        $optionalInactive = OptionGroup::factory()->create(['branch_id' => $branch->id, 'name' => 'Inactive optional', 'slug' => 'inactive-optional', 'is_active' => false]);
        $this->choice($optionalInactive, 'Gone', 'gone', 0);
        $this->assignment($activeProduct, $optionalInactive, 0, 1, 3);

        $inactiveRequiredIncluded = $this->product($branch, $published, 'Inactive required', 'inactive-required');
        $inactiveRequired = OptionGroup::factory()->create(['branch_id' => $branch->id, 'name' => 'Inactive required', 'slug' => 'inactive-required-group', 'is_active' => false]);
        $this->choice($inactiveRequired, 'Gone', 'gone-required', 0);
        $this->assignment($inactiveRequiredIncluded, $inactiveRequired, 1, 1);

        $shortChoices = $this->product($branch, $published, 'Too few choices', 'too-few-choices');
        $shortGroup = OptionGroup::factory()->create(['branch_id' => $branch->id, 'name' => 'Two required', 'slug' => 'two-required']);
        $this->choice($shortGroup, 'Only one', 'only-one', 0);
        $this->choice($shortGroup, 'Unavailable', 'unavailable-required', 0, 1, false);
        $this->assignment($shortChoices, $shortGroup, 2, 2);

        $this->product($branch, $published, 'Unavailable dish', 'unavailable-dish', 2, ['is_available' => false]);

        $inactiveCategory = $this->category($branch, 'Inactive category', 'inactive-category', 2, false);
        $this->product($branch, $inactiveCategory, 'Dish in inactive category', 'inactive-category-dish');

        $emptyCategory = $this->category($branch, 'Only unavailable', 'only-unavailable', 3);
        $this->product($branch, $emptyCategory, 'Unavailable only', 'unavailable-only', 0, ['is_available' => false]);

        $data = $this->getJson("/api/public/branches/{$branch->id}/menu")->assertOk()->json('data');
        // Inactive categories stay hidden; a category of sold-out dishes is still listed.
        $this->assertSame([$published->id, $emptyCategory->id], array_column($data['categories'], 'id'));
        $availability = array_column($data['categories'][0]['products'], 'is_available', 'slug');
        ksort($availability);
        // Unavailable dishes, and dishes whose required choice cannot be made, are sold out.
        $this->assertSame([
            'available-dish' => true,
            'inactive-required' => false,
            'too-few-choices' => false,
            'unavailable-dish' => false,
        ], $availability);
        $this->assertSame(['unavailable-only' => false], array_column($data['categories'][1]['products'], 'is_available', 'slug'));
        $this->assertNotContains('inactive-category-dish', array_column($data['categories'][0]['products'], 'slug'));

        // Labelled is not orderable: the cart quote still refuses every sold-out dish.
        $soldOut = collect($data['categories'])->flatMap(fn (array $category) => $category['products'])->where('is_available', false);
        $this->assertCount(4, $soldOut);
        foreach ($soldOut as $dish) {
            $quote = $this->postJson("/api/public/branches/{$branch->id}/cart/quote", [
                'lines' => [['id' => 'line-'.$dish['slug'], 'product_id' => $dish['id'], 'choice_ids' => [], 'quantity' => 1, 'note' => null]],
            ])->assertOk();
            $this->assertFalse($quote->json('data.valid'), $dish['slug'].' must not be quotable.');
        }

        $data['categories'][0]['products'] = array_values(array_filter($data['categories'][0]['products'], fn (array $dish) => $dish['slug'] === 'available-dish'));

        $product = $data['categories'][0]['products'][0];
        $this->assertSame([$optional->id], array_column($product['groups'], 'id'));
        $this->assertSame(['extra'], array_column($product['groups'][0]['choices'], 'slug'));
    }

    public function test_public_menu_enforces_branch_isolation_and_restaurant_branch_eligibility(): void
    {
        $approved = $this->approvedRestaurant('Published restaurant');
        $branchA = $this->branch($approved, 'Branch A', 'branch-a');
        $branchB = $this->branch($approved, 'Branch B', 'branch-b');
        $categoryA = $this->category($branchA, 'A category', 'a-category');
        $categoryB = $this->category($branchB, 'B category', 'b-category');
        $this->product($branchA, $categoryA, 'A dish', 'a-dish');
        $this->product($branchB, $categoryB, 'B dish', 'b-dish');

        $data = $this->getJson("/api/public/branches/{$branchA->id}/menu")->assertOk()->json('data');
        $this->assertSame('Branch A', $data['branch']['name']);
        $this->assertSame([$categoryA->id], array_column($data['categories'], 'id'));
        $this->assertSame(['a-dish'], array_column($data['categories'][0]['products'], 'slug'));

        $branchB->forceFill(['status' => Branch::STATUS_SUSPENDED])->save();
        $this->getJson("/api/public/branches/{$branchB->id}/menu")->assertNotFound();

        foreach ([Restaurant::STATUS_PENDING, Restaurant::STATUS_SUSPENDED, Restaurant::STATUS_REJECTED] as $status) {
            $restaurant = Restaurant::factory()->create();
            $restaurant->forceFill(['status' => $status])->save();
            $branch = $this->branch($restaurant, 'Hidden branch', 'hidden-'.strtolower($status));
            $category = $this->category($branch, 'Hidden category', 'hidden-category-'.strtolower($status));
            $this->product($branch, $category, 'Hidden dish', 'hidden-dish-'.strtolower($status));

            $this->getJson("/api/public/branches/{$branch->id}/menu")->assertNotFound();
        }

        $this->postJson("/api/public/branches/{$branchA->id}/menu")->assertStatus(405);
    }

    public function test_public_discovery_lists_only_eligible_branches_with_available_dishes(): void
    {
        $beta = $this->approvedRestaurant('Beta Kitchen');
        $betaFar = $this->branch($beta, 'Stacioni', 'stacioni');
        $betaFar->forceFill(['city' => 'Ferizaj'])->save();
        $betaNear = $this->branch($beta, 'Qendra', 'qendra');
        $betaNear->forceFill(['city' => 'Lipjan'])->save();
        $betaCategory = $this->category($betaNear, 'Published', 'published');
        $this->product($betaNear, $betaCategory, 'Dish one', 'dish-one');
        $this->product($betaNear, $betaCategory, 'Dish two', 'dish-two', 1);
        $betaFarCategory = $this->category($betaFar, 'Published far', 'published-far');
        $this->product($betaFar, $betaFarCategory, 'Far dish', 'far-dish');

        $empty = $this->branch($beta, 'Empty', 'empty');
        $this->category($empty, 'Empty category', 'empty-category');
        $unavailable = $this->branch($beta, 'Unavailable', 'unavailable');
        $unavailableCategory = $this->category($unavailable, 'Unavailable category', 'unavailable-category');
        $this->product($unavailable, $unavailableCategory, 'Unavailable dish', 'unavailable-dish', 0, ['is_available' => false]);
        $inactive = $this->branch($beta, 'Inactive menu', 'inactive-menu');
        $inactiveCategory = $this->category($inactive, 'Inactive category', 'inactive-category', 0, false);
        $this->product($inactive, $inactiveCategory, 'Inactive dish', 'inactive-dish');
        $suspended = $this->branch($beta, 'Suspended', 'suspended');
        $suspended->forceFill(['status' => Branch::STATUS_SUSPENDED])->save();
        $suspendedCategory = $this->category($suspended, 'Suspended category', 'suspended-category');
        $this->product($suspended, $suspendedCategory, 'Suspended dish', 'suspended-dish');

        $unserviceable = $this->product($betaNear, $betaCategory, 'Unserviceable dish', 'unserviceable-dish', 2);
        $unpublishedRequired = OptionGroup::factory()->create([
            'branch_id' => $betaNear->id,
            'name' => 'Unpublished required',
            'slug' => 'unpublished-required',
            'is_active' => false,
        ]);
        $this->choice($unpublishedRequired, 'Gone', 'unpublished-gone', 0);
        $this->assignment($unserviceable, $unpublishedRequired, 1, 1);

        $unserviceableOnly = $this->branch($beta, 'Unserviceable only', 'unserviceable-only');
        $unserviceableCategory = $this->category($unserviceableOnly, 'Unserviceable category', 'unserviceable-category');
        $unserviceableDish = $this->product($unserviceableOnly, $unserviceableCategory, 'Hidden dish', 'hidden-unserviceable-dish');
        $tooFewRequired = OptionGroup::factory()->create([
            'branch_id' => $unserviceableOnly->id,
            'name' => 'Too few required',
            'slug' => 'too-few-required',
        ]);
        $this->choice($tooFewRequired, 'Only choice', 'only-choice', 0);
        $this->assignment($unserviceableDish, $tooFewRequired, 2, 2);

        $pendingRestaurant = Restaurant::factory()->create(['name' => 'Pending Kitchen']);
        $pendingBranch = $this->branch($pendingRestaurant, 'Pending', 'pending');
        $pendingCategory = $this->category($pendingBranch, 'Pending category', 'pending-category');
        $this->product($pendingBranch, $pendingCategory, 'Pending dish', 'pending-dish');

        $alpha = $this->approvedRestaurant('Alpha Kitchen');
        $alphaBranch = $this->branch($alpha, 'Main', 'main');
        $alphaCategory = $this->category($alphaBranch, 'Alpha category', 'alpha-category');
        $this->product($alphaBranch, $alphaCategory, 'Alpha dish', 'alpha-dish');

        $response = $this->getJson('/api/public/branches')->assertOk();
        $this->assertSame(3, $response->json('meta.total'));
        $this->assertSame(
            [['Alpha Kitchen', 'Main'], ['Beta Kitchen', 'Qendra'], ['Beta Kitchen', 'Stacioni']],
            array_map(fn (array $branch) => [$branch['restaurant']['name'], $branch['name']], $response->json('data'))
        );
        $this->assertSame([2, 1], [$response->json('data.1.available_products_count'), $response->json('data.2.available_products_count')]);
        $this->assertArrayNotHasKey('status', $response->json('data.0'));
        $this->assertArrayNotHasKey('contact_email', $response->json('data.0'));

        $this->getJson('/api/public/branches?search=Ferizaj')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.slug', 'stacioni');
        $this->getJson('/api/public/branches?search=Alpha')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.slug', 'main');
        $this->getJson('/api/public/branches?search=%25')->assertOk()->assertJsonCount(0, 'data');

        $page = $this->getJson('/api/public/branches?per_page=1&page=2')->assertOk();
        $this->assertSame(3, $page->json('meta.last_page'));
        $this->assertSame(2, $page->json('meta.current_page'));
        $this->assertSame('Qendra', $page->json('data.0.name'));

        $this->getJson('/api/public/branches?per_page=25')->assertUnprocessable();
        $this->getJson('/api/public/branches?page=0')->assertUnprocessable();
        $this->getJson('/api/public/branches?search='.str_repeat('a', 101))->assertUnprocessable();
    }

    public function test_public_discovery_search_matches_restaurant_branch_and_city_for_eligible_branches_only(): void
    {
        $sofra = $this->approvedRestaurant('Sofra Kitchen');
        $qendra = $this->branch($sofra, 'Qendra', 'qendra');
        $qendra->forceFill(['city' => 'Lipjan'])->save();
        $qendraCategory = $this->category($qendra, 'Qendra menu', 'qendra-menu');
        $this->product($qendra, $qendraCategory, 'Qendra dish', 'qendra-dish');

        $stacioni = $this->branch($sofra, 'Stacioni', 'stacioni');
        $stacioni->forceFill(['city' => 'Ferizaj'])->save();
        $stacioniCategory = $this->category($stacioni, 'Stacioni menu', 'stacioni-menu');
        $this->product($stacioni, $stacioniCategory, 'Stacioni dish', 'stacioni-dish');

        $empty = $this->branch($sofra, 'Sofra Empty', 'sofra-empty');
        $empty->forceFill(['city' => 'Lipjan'])->save();
        $emptyCategory = $this->category($empty, 'Empty menu', 'empty-menu');
        $this->product($empty, $emptyCategory, 'Empty dish', 'empty-dish', 0, ['is_available' => false]);

        $suspended = $this->branch($sofra, 'Sofra Depot', 'sofra-depot');
        $suspended->forceFill(['city' => 'Lipjan', 'status' => Branch::STATUS_SUSPENDED])->save();
        $suspendedCategory = $this->category($suspended, 'Depot menu', 'depot-menu');
        $this->product($suspended, $suspendedCategory, 'Depot dish', 'depot-dish');

        $roma = $this->approvedRestaurant('Pizza Roma');
        $arberia = $this->branch($roma, 'Arberia', 'arberia');
        $arberia->forceFill(['city' => 'Lipjan'])->save();
        $arberiaCategory = $this->category($arberia, 'Roma menu', 'roma-menu');
        $this->product($arberia, $arberiaCategory, 'Roma dish', 'roma-dish');

        $pending = Restaurant::factory()->create(['name' => 'Sofra Pending']);
        $pendingBranch = $this->branch($pending, 'Sofra Pending Branch', 'pending-branch');
        $pendingBranch->forceFill(['city' => 'Lipjan'])->save();
        $pendingCategory = $this->category($pendingBranch, 'Pending menu', 'pending-menu');
        $this->product($pendingBranch, $pendingCategory, 'Pending dish', 'pending-dish');

        $sofraResults = $this->getJson('/api/public/branches?search=Sofra')->assertOk();
        $this->assertSame(2, $sofraResults->json('meta.total'));
        $this->assertSame(
            [['Sofra Kitchen', 'Qendra'], ['Sofra Kitchen', 'Stacioni']],
            array_map(fn (array $branch) => [$branch['restaurant']['name'], $branch['name']], $sofraResults->json('data'))
        );

        $this->getJson('/api/public/branches?search=Stacioni')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Stacioni');
        $this->getJson('/api/public/branches?search=Ferizaj')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Stacioni');
        $this->getJson('/api/public/branches?search=Arberia')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.name', 'Arberia');
        $this->getJson('/api/public/branches?search=Pizza')->assertOk()->assertJsonCount(1, 'data')->assertJsonPath('data.0.restaurant.name', 'Pizza Roma');

        $lipjan = $this->getJson('/api/public/branches?search=Lipjan')->assertOk();
        $this->assertSame(2, $lipjan->json('meta.total'));
        $this->assertSame(
            [['Pizza Roma', 'Arberia'], ['Sofra Kitchen', 'Qendra']],
            array_map(fn (array $branch) => [$branch['restaurant']['name'], $branch['name']], $lipjan->json('data'))
        );

        foreach (['Sofra Empty', 'Sofra Depot', 'Sofra Pending', 'No such branch'] as $term) {
            $this->getJson('/api/public/branches?search='.rawurlencode($term))->assertOk()->assertJsonCount(0, 'data');
        }
    }

    public function test_public_discovery_pagination_is_deterministic_and_validates_bounds(): void
    {
        foreach ([['Alpha Kitchen', ['Main', 'Second']], ['Beta Kitchen', ['Main', 'Second']], ['Gamma Kitchen', ['Only']]] as [$restaurantName, $branchNames]) {
            $restaurant = $this->approvedRestaurant($restaurantName);

            foreach ($branchNames as $index => $branchName) {
                $slug = strtolower($branchName).'-'.$index;
                $branch = $this->branch($restaurant, $branchName, $slug);
                $category = $this->category($branch, $branchName.' menu', $slug.'-menu');
                $this->product($branch, $category, $branchName.' dish', $slug.'-dish');
            }
        }

        $first = $this->getJson('/api/public/branches?per_page=2&page=1')->assertOk();
        $this->assertSame(5, $first->json('meta.total'));
        $this->assertSame(1, $first->json('meta.current_page'));
        $this->assertSame(3, $first->json('meta.last_page'));
        $this->assertSame(
            [['Alpha Kitchen', 'Main'], ['Alpha Kitchen', 'Second']],
            array_map(fn (array $branch) => [$branch['restaurant']['name'], $branch['name']], $first->json('data'))
        );

        $second = $this->getJson('/api/public/branches?per_page=2&page=2')->assertOk();
        $this->assertSame(2, $second->json('meta.current_page'));
        $this->assertSame(3, $second->json('meta.last_page'));
        $this->assertSame(
            [['Beta Kitchen', 'Main'], ['Beta Kitchen', 'Second']],
            array_map(fn (array $branch) => [$branch['restaurant']['name'], $branch['name']], $second->json('data'))
        );

        $third = $this->getJson('/api/public/branches?per_page=2&page=3')->assertOk();
        $this->assertSame(3, $third->json('meta.current_page'));
        $this->assertSame(3, $third->json('meta.last_page'));
        $this->assertSame([['Gamma Kitchen', 'Only']], array_map(fn (array $branch) => [$branch['restaurant']['name'], $branch['name']], $third->json('data')));

        $beyond = $this->getJson('/api/public/branches?per_page=2&page=4')->assertOk();
        $this->assertSame(4, $beyond->json('meta.current_page'));
        $this->assertSame(3, $beyond->json('meta.last_page'));
        $this->assertSame(5, $beyond->json('meta.total'));
        $beyond->assertJsonCount(0, 'data');

        foreach (['page=0', 'page=-1', 'page=abc', 'per_page=0', 'per_page=25', 'per_page=abc', 'search[]=Sofra'] as $query) {
            $this->getJson('/api/public/branches?'.$query)->assertUnprocessable();
        }
    }

    public function test_public_menu_query_count_does_not_grow_with_more_products(): void
    {
        $restaurant = $this->approvedRestaurant();
        $branch = $this->branch($restaurant);
        $category = $this->category($branch, 'Menu', 'menu');
        $this->product($branch, $category, 'First dish', 'first-dish');

        DB::enableQueryLog();
        DB::flushQueryLog();
        $this->getJson("/api/public/branches/{$branch->id}/menu")->assertOk();
        $baseline = count(DB::getQueryLog());

        foreach (range(1, 8) as $index) {
            $this->product($branch, $category, "Dish {$index}", "dish-{$index}", $index);
        }
        DB::flushQueryLog();
        $this->getJson("/api/public/branches/{$branch->id}/menu")->assertOk()->assertJsonCount(9, 'data.categories.0.products');
        $withMoreProducts = count(DB::getQueryLog());

        $this->assertSame($baseline, $withMoreProducts, 'Adding products must not add N+1 menu queries.');
        $this->assertLessThanOrEqual(8, $baseline);
    }
}
