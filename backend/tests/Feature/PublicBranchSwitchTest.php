<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\MenuCategory;
use App\Models\OpeningHour;
use App\Models\Product;
use App\Models\Restaurant;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Carbon;
use Tests\TestCase;

/**
 * The public menu lists the restaurant's other public branches so a customer can
 * switch location from the restaurant page.
 */
class PublicBranchSwitchTest extends TestCase
{
    use RefreshDatabase;

    private function restaurant(string $name, string $status = Restaurant::STATUS_APPROVED): Restaurant
    {
        $restaurant = Restaurant::factory()->create(['name' => $name]);
        $restaurant->forceFill(['status' => $status, 'approved_at' => now()->utc()])->save();

        return $restaurant;
    }

    private function branch(Restaurant $restaurant, string $name, string $city = 'Lipjan', bool $withDish = true, string $status = Branch::STATUS_ACTIVE): Branch
    {
        $branch = Branch::factory()->create(['restaurant_id' => $restaurant->id, 'name' => $name, 'slug' => strtolower(str_replace(' ', '-', $name)), 'city' => $city, 'timezone' => 'Europe/Belgrade']);
        $branch->forceFill(['status' => $status])->save();
        $category = MenuCategory::factory()->create(['branch_id' => $branch->id, 'is_active' => true]);
        Product::factory()->create(['branch_id' => $branch->id, 'menu_category_id' => $category->id, 'is_available' => $withDish]);

        return $branch;
    }

    public function test_the_menu_lists_the_restaurants_public_branches_by_name_with_public_fields_only(): void
    {
        $restaurant = $this->restaurant('Arberia');
        $stacion = $this->branch($restaurant, 'Stacion', 'Prishtinë');
        $qender = $this->branch($restaurant, 'Qendër');
        $this->branch($restaurant, 'Suspended', 'Lipjan', true, Branch::STATUS_SUSPENDED);
        $this->branch($restaurant, 'Empty', 'Lipjan', false);
        $this->branch($this->restaurant('Other kitchen'), 'Elsewhere');

        $data = $this->getJson("/api/public/branches/{$qender->id}/menu")->assertOk()->json('data.restaurant');

        $this->assertSame(['id', 'name', 'slug', 'description', 'branches'], array_keys($data));
        $this->assertSame([$qender->id, $stacion->id], array_column($data['branches'], 'id'));
        $this->assertSame(['id', 'name', 'slug', 'city', 'open_now'], array_keys($data['branches'][0]));
        $this->assertSame('Prishtinë', $data['branches'][1]['city']);
        $this->assertNull($data['branches'][0]['open_now'], 'No hours means unknown, not closed.');
    }

    public function test_the_viewed_branch_is_listed_even_when_all_its_dishes_are_sold_out(): void
    {
        $restaurant = $this->restaurant('Arberia');
        $soldOut = $this->branch($restaurant, 'Sold out', 'Lipjan', false);
        $other = $this->branch($restaurant, 'Open one');

        $ids = array_column($this->getJson("/api/public/branches/{$soldOut->id}/menu")->assertOk()->json('data.restaurant.branches'), 'id');
        $this->assertSame([$other->id, $soldOut->id], $ids);

        // From the other branch, the sold-out one is not offered, matching discovery.
        $ids = array_column($this->getJson("/api/public/branches/{$other->id}/menu")->assertOk()->json('data.restaurant.branches'), 'id');
        $this->assertSame([$other->id], $ids);
    }

    public function test_each_branch_reports_whether_it_is_open_now_in_its_own_hours(): void
    {
        Carbon::setTestNow(Carbon::parse('2026-12-02 10:00', 'Europe/Belgrade')); // a Wednesday
        $restaurant = $this->restaurant('Arberia');
        $open = $this->branch($restaurant, 'A open');
        $closed = $this->branch($restaurant, 'B closed');
        OpeningHour::create(['branch_id' => $open->id, 'weekday' => 3, 'opens_at' => '08:00', 'closes_at' => '16:00', 'closes_next_day' => false]);
        OpeningHour::create(['branch_id' => $closed->id, 'weekday' => 3, 'opens_at' => '12:00', 'closes_at' => '22:00', 'closes_next_day' => false]);

        $branches = $this->getJson("/api/public/branches/{$open->id}/menu")->assertOk()->json('data.restaurant.branches');
        $this->assertSame([true, false], array_column($branches, 'open_now'));
        Carbon::setTestNow();
    }
}
