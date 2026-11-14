<?php

namespace Database\Seeders;

use App\Models\Branch;
use App\Models\MenuCategory;
use App\Models\OptionChoice;
use App\Models\OptionGroup;
use App\Models\Product;
use App\Models\ProductOptionGroup;
use App\Models\Station;
use Illuminate\Database\Seeder;
use Illuminate\Support\Facades\DB;

class MenuDemoSeeder extends Seeder
{
    public function run(): void
    {
        $menus = [
            'demo-pizzeria-ardhi' => [['Margherita', 800], ['Pepperoni', 950], ['Vegetarian pizza', 900]],
            'demo-kuzhina-lisi' => [['Grilled vegetables', 650], ['Traditional bean stew', 550], ['Chicken plate', 850]],
            'demo-furra-drita' => [['Cheese pastry', 250], ['Spinach pastry', 230], ['Espresso', 150]],
        ];
        foreach ($menus as $restaurantSlug => $items) {
            $branches = Branch::whereHas('restaurant', fn ($query) => $query->where('slug', $restaurantSlug)
                ->where('description', 'Fictional restaurant for Sofra development and testing.'))
                ->whereIn('slug', ['qender', 'stacion'])->get();
            foreach ($branches as $branch) {
                DB::transaction(function () use ($branch, $items) {
                    // Serialize repeat runs; an existing reserved namespace belongs to its current owner.
                    Branch::whereKey($branch->id)->lockForUpdate()->firstOrFail();
                    foreach ([MenuCategory::class, Station::class, OptionGroup::class, Product::class] as $model) {
                        if ($model::where('branch_id', $branch->id)->where('slug', 'like', 'demo-menu-%')->exists()) {
                            return;
                        }
                    }
                    $category = MenuCategory::create(['branch_id' => $branch->id, 'slug' => 'demo-menu-selection', 'name' => 'Demo menu — fictional', 'description' => 'Fictional menu for development.']);
                    $station = Station::create(['branch_id' => $branch->id, 'slug' => 'demo-menu-kitchen', 'name' => 'Demo preparation']);
                    $groups = [];
                    foreach ([['portion', 1, 1, [['Standard', 0], ['Large', 200], ['Small', -50]]], ['extras', 0, 2, [['Extra cheese', 150], ['Mushrooms', 80], ['No added salt', 0]]]] as [$slug, $min, $max, $choices]) {
                        $group = OptionGroup::create(['branch_id' => $branch->id, 'slug' => 'demo-menu-'.$slug, 'name' => 'Demo '.$slug]);
                        foreach ($choices as $index => [$name, $delta]) {
                            OptionChoice::create(['option_group_id' => $group->id, 'name' => $name, 'slug' => 'demo-choice-'.$index, 'price_delta_cents' => $delta, 'sort_order' => $index]);
                        }
                        $groups[] = [$group, $min, $max];
                    }
                    foreach ($items as $index => [$name, $price]) {
                        $product = Product::create(['branch_id' => $branch->id, 'menu_category_id' => $category->id, 'station_id' => $station->id, 'name' => 'Demo '.$name, 'slug' => 'demo-menu-item-'.$index, 'description' => 'Fictional example; ingredients and allergens require restaurant verification.', 'price_cents' => $price, 'prep_minutes' => 10, 'sort_order' => $index]);
                        // Two shared groups for the first two items; the third demonstrates base-only pricing.
                        if ($index < 2) {
                            foreach ($groups as $order => [$group, $min, $max]) {
                                ProductOptionGroup::create(['branch_id' => $branch->id, 'product_id' => $product->id, 'option_group_id' => $group->id, 'min_selections' => $min, 'max_selections' => $max, 'sort_order' => $order]);
                            }
                        }
                    }
                });
            }
        }
    }
}
