<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\BusinessCategory;
use App\Models\MenuCategory;
use App\Models\OpeningHour;
use App\Models\Product;
use App\Models\Restaurant;
use Carbon\Carbon;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

/**
 * The directory's "open now" filter: each branch's own hours, read in its own
 * timezone, decide; pagination and the filter counts follow the open list.
 */
class PublicOpenNowTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        // Wednesday 12:00 in Belgrade (UTC+1 in November).
        Carbon::setTestNow(Carbon::parse('2026-11-18 12:00:00', 'Europe/Belgrade'));

        $pizzeria = BusinessCategory::factory()->create(['name' => 'Pizzeria', 'slug' => 'pizzeria']);
        $bakery = BusinessCategory::factory()->create(['name' => 'Bakery', 'slug' => 'bakery']);
        $cafe = BusinessCategory::factory()->create(['name' => 'Cafe', 'slug' => 'cafe']);

        $pizza = $this->restaurant('Alpha Pizza', $pizzeria);
        $this->branch($pizza, 'Qendra', 'Lipjan', [[3, '09:00', '17:00', false]]);
        $this->branch($pizza, 'Stacioni', 'Ferizaj', [[3, '18:00', '01:00', true]]);
        $this->branch($this->restaurant('Beta Bakery', $bakery), 'Qendra', 'Lipjan', [[2, '22:00', '02:00', true], [3, '06:00', '13:00', false]]);
        // No hours saved: unknown, so never listed as open.
        $this->branch($this->restaurant('Gamma Cafe', $cafe), 'Sheshi', 'Ferizaj', []);
        // Open by its hours, but suspended: never discoverable.
        $suspended = $this->branch($this->restaurant('Delta Pizza', $pizzeria), 'Qendra', 'Lipjan', [[3, '00:00', '23:59', false]]);
        $suspended->forceFill(['status' => Branch::STATUS_SUSPENDED])->save();
    }

    protected function tearDown(): void
    {
        Carbon::setTestNow();
        parent::tearDown();
    }

    private function restaurant(string $name, BusinessCategory $category): Restaurant
    {
        $restaurant = Restaurant::factory()->create(['name' => $name, 'business_category_id' => $category->id]);
        $restaurant->forceFill(['status' => Restaurant::STATUS_APPROVED, 'approved_at' => now()->utc()])->save();

        return $restaurant;
    }

    /** @param list<array{int, string, string, bool}> $hours */
    private function branch(Restaurant $restaurant, string $name, string $city, array $hours): Branch
    {
        $branch = Branch::factory()->create(['restaurant_id' => $restaurant->id, 'name' => $name, 'city' => $city, 'timezone' => 'Europe/Belgrade']);
        $menu = MenuCategory::factory()->create(['branch_id' => $branch->id, 'is_active' => true]);
        Product::factory()->create(['branch_id' => $branch->id, 'menu_category_id' => $menu->id, 'is_available' => true]);
        foreach ($hours as [$weekday, $opens, $closes, $nextDay]) {
            OpeningHour::create(['branch_id' => $branch->id, 'weekday' => $weekday, 'opens_at' => $opens, 'closes_at' => $closes, 'closes_next_day' => $nextDay]);
        }

        return $branch;
    }

    /** @return list<string> */
    private function names(TestResponse $response): array
    {
        return array_map(fn (array $row) => $row['restaurant']['name'].' · '.$row['name'], $response->json('data'));
    }

    public function test_only_branches_open_now_are_listed(): void
    {
        $response = $this->getJson('/api/public/branches?open_now=1')->assertOk()->assertJsonPath('meta.total', 2);

        $this->assertSame(['Alpha Pizza · Qendra', 'Beta Bakery · Qendra'], $this->names($response));
    }

    public function test_every_branch_says_whether_it_is_open_and_carries_its_hours(): void
    {
        $rows = collect($this->getJson('/api/public/branches')->assertOk()->assertJsonPath('meta.total', 4)->json('data'))
            ->keyBy(fn (array $row) => $row['restaurant']['name'].' · '.$row['name']);

        $this->assertTrue($rows['Alpha Pizza · Qendra']['open_now']);
        $this->assertFalse($rows['Alpha Pizza · Stacioni']['open_now']);
        $this->assertNull($rows['Gamma Cafe · Sheshi']['open_now']);
        $this->assertSame('Europe/Belgrade', $rows['Beta Bakery · Qendra']['timezone']);
        $this->assertSame([
            ['weekday' => 2, 'opens_at' => '22:00', 'closes_at' => '02:00', 'closes_next_day' => true],
            ['weekday' => 3, 'opens_at' => '06:00', 'closes_at' => '13:00', 'closes_next_day' => false],
        ], $rows['Beta Bakery · Qendra']['opening_hours']);
    }

    public function test_open_branches_come_first_and_lead_the_featured_dishes(): void
    {
        // A photo on a closed branch's dish still doesn't put it ahead of an open one.
        $closed = Branch::query()->where('name', 'Stacioni')->firstOrFail();
        Product::query()->where('branch_id', $closed->id)->update(['image_path' => 'products/closed.jpg']);

        $this->assertSame(
            ['Alpha Pizza · Qendra', 'Beta Bakery · Qendra', 'Alpha Pizza · Stacioni', 'Gamma Cafe · Sheshi'],
            $this->names($this->getJson('/api/public/branches')->assertOk()),
        );
        $featured = $this->getJson('/api/public/branches?featured=1')->assertOk()->json('featured');
        $open = $this->getJson('/api/public/branches?open_now=1')->json('data.*.id');
        $this->assertContains($featured[0]['branch_id'], $open);
        $this->assertContains($featured[1]['branch_id'], $open);
        $this->assertSame($closed->id, $featured[2]['branch_id']);
    }

    public function test_pagination_counts_only_open_branches(): void
    {
        $first = $this->getJson('/api/public/branches?open_now=1&per_page=1')->assertOk()
            ->assertJsonPath('meta.total', 2)->assertJsonPath('meta.last_page', 2);
        $second = $this->getJson('/api/public/branches?open_now=1&per_page=1&page=2')->assertOk();

        $this->assertSame(['Alpha Pizza · Qendra'], $this->names($first));
        $this->assertSame(['Beta Bakery · Qendra'], $this->names($second));
    }

    public function test_filter_counts_follow_open_now_and_combine_with_other_filters(): void
    {
        $response = $this->getJson('/api/public/branches?open_now=1&city=Ferizaj')->assertOk()->assertJsonPath('meta.total', 0);

        $this->assertSame([['name' => 'Ferizaj', 'count' => 0], ['name' => 'Lipjan', 'count' => 2]], $response->json('meta.filters.cities'));
        $this->assertSame([
            ['slug' => 'bakery', 'name' => 'Bakery', 'count' => 0],
            ['slug' => 'cafe', 'name' => 'Cafe', 'count' => 0],
            ['slug' => 'pizzeria', 'name' => 'Pizzeria', 'count' => 0],
        ], $response->json('meta.filters.categories'));

        $this->assertSame(['Alpha Pizza · Qendra'],
            $this->names($this->getJson('/api/public/branches?open_now=1&category=pizzeria')->assertOk()));
    }

    public function test_the_open_list_changes_with_the_time_including_overnight_shifts(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-11-18 23:30:00', 'Europe/Belgrade'));
        $this->assertSame(['Alpha Pizza · Stacioni'], $this->names($this->getJson('/api/public/branches?open_now=1')->assertOk()));

        // Thursday 00:30: still Wednesday's overnight shift.
        Carbon::setTestNow(Carbon::parse('2026-11-19 00:30:00', 'Europe/Belgrade'));
        $this->assertSame(['Alpha Pizza · Stacioni'], $this->names($this->getJson('/api/public/branches?open_now=1')->assertOk()));

        Carbon::setTestNow(Carbon::parse('2026-11-19 01:00:00', 'Europe/Belgrade'));
        $this->getJson('/api/public/branches?open_now=1')->assertOk()->assertJsonPath('meta.total', 0)->assertJsonPath('data', []);
    }

    public function test_open_now_off_lists_everything_and_bad_values_are_refused(): void
    {
        $this->getJson('/api/public/branches?open_now=0')->assertOk()->assertJsonPath('meta.total', 4);
        $this->getJson('/api/public/branches?open_now=maybe')->assertUnprocessable()->assertJsonValidationErrors(['open_now']);
    }
}
