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
use Illuminate\Support\Facades\Storage;

class MenuDemoSeeder extends Seeder
{
    private const CATEGORY_SLUG = 'demo-menu-selection';

    private const CATEGORY_NAME = 'Demo menu — fictional';

    /**
     * Fictional product catalogue. Slugs 0-2 are the original Day 5 records and
     * keep their existing names, prices and option assignments.
     *
     * @var array<string, array<int, array{slug: string, name: string, price: int, prep: int, available?: bool, groups?: array<int, string>}>>
     */
    private const MENUS = [
        'demo-pizzeria-ardhi' => [
            ['slug' => 'demo-menu-item-0', 'name' => 'Demo Margherita', 'price' => 800, 'prep' => 10, 'groups' => ['portion', 'extras']],
            ['slug' => 'demo-menu-item-1', 'name' => 'Demo Pepperoni', 'price' => 950, 'prep' => 12, 'groups' => ['portion', 'extras']],
            ['slug' => 'demo-menu-item-2', 'name' => 'Demo Vegetarian pizza', 'price' => 900, 'prep' => 15],
            ['slug' => 'demo-menu-item-3', 'name' => 'Demo Four cheese', 'price' => 1050, 'prep' => 14, 'groups' => ['portion', 'extras']],
            ['slug' => 'demo-menu-item-4', 'name' => 'Demo Garlic bread', 'price' => 350, 'prep' => 5],
            ['slug' => 'demo-menu-item-5', 'name' => 'Demo Seasonal pizza (sold out)', 'price' => 1100, 'prep' => 18, 'available' => false, 'groups' => ['portion']],
        ],
        'demo-kuzhina-lisi' => [
            ['slug' => 'demo-menu-item-0', 'name' => 'Demo Grilled vegetables', 'price' => 650, 'prep' => 10],
            ['slug' => 'demo-menu-item-1', 'name' => 'Demo Traditional bean stew', 'price' => 550, 'prep' => 15],
            ['slug' => 'demo-menu-item-2', 'name' => 'Demo Chicken plate', 'price' => 850, 'prep' => 18],
            ['slug' => 'demo-menu-item-3', 'name' => 'Demo Stuffed pepper', 'price' => 700, 'prep' => 20, 'groups' => ['portion', 'extras']],
            ['slug' => 'demo-menu-item-4', 'name' => 'Demo House salad', 'price' => 450, 'prep' => 7],
            ['slug' => 'demo-menu-item-5', 'name' => 'Demo Seasonal stew (sold out)', 'price' => 600, 'prep' => 25, 'available' => false, 'groups' => ['portion']],
        ],
        'demo-furra-drita' => [
            ['slug' => 'demo-menu-item-0', 'name' => 'Demo Cheese pastry', 'price' => 250, 'prep' => 5],
            ['slug' => 'demo-menu-item-1', 'name' => 'Demo Spinach pastry', 'price' => 230, 'prep' => 5],
            ['slug' => 'demo-menu-item-2', 'name' => 'Demo Espresso', 'price' => 150, 'prep' => 3],
            ['slug' => 'demo-menu-item-3', 'name' => 'Demo Butter croissant', 'price' => 220, 'prep' => 6, 'groups' => ['portion', 'extras']],
            ['slug' => 'demo-menu-item-4', 'name' => 'Demo Fruit tart', 'price' => 320, 'prep' => 8],
            ['slug' => 'demo-menu-item-5', 'name' => 'Demo Burek (sold out)', 'price' => 300, 'prep' => 12, 'available' => false, 'groups' => ['portion']],
        ],
        'demo-laboratori-i-shpejte' => [
            ['slug' => 'demo-menu-item-0', 'name' => 'Demo Classic burger', 'price' => 750, 'prep' => 12, 'groups' => ['portion', 'extras']],
            ['slug' => 'demo-menu-item-1', 'name' => 'Demo Chicken burger', 'price' => 820, 'prep' => 14, 'groups' => ['portion', 'extras']],
            ['slug' => 'demo-menu-item-2', 'name' => 'Demo Veggie burger', 'price' => 700, 'prep' => 12, 'groups' => ['portion', 'extras']],
            ['slug' => 'demo-menu-item-3', 'name' => 'Demo Fries', 'price' => 250, 'prep' => 6],
            ['slug' => 'demo-menu-item-4', 'name' => 'Demo Onion rings', 'price' => 300, 'prep' => 7],
            ['slug' => 'demo-menu-item-5', 'name' => 'Demo Milkshake (sold out)', 'price' => 420, 'prep' => 4, 'available' => false, 'groups' => ['portion']],
        ],
        'demo-kafe-panorama' => [
            ['slug' => 'demo-menu-item-0', 'name' => 'Demo Espresso', 'price' => 150, 'prep' => 3],
            ['slug' => 'demo-menu-item-1', 'name' => 'Demo Cappuccino', 'price' => 180, 'prep' => 3],
            ['slug' => 'demo-menu-item-2', 'name' => 'Demo Iced latte', 'price' => 280, 'prep' => 5, 'groups' => ['portion', 'extras']],
            ['slug' => 'demo-menu-item-3', 'name' => 'Demo Lemonade', 'price' => 250, 'prep' => 4],
            ['slug' => 'demo-menu-item-4', 'name' => 'Demo Croissant', 'price' => 220, 'prep' => 6],
            ['slug' => 'demo-menu-item-5', 'name' => 'Demo Cake slice (sold out)', 'price' => 350, 'prep' => 5, 'available' => false, 'groups' => ['portion']],
        ],
    ];

    /**
     * CC0 photos from Wikimedia Commons, committed in seeders/assets/demo-photos
     * (see CREDITS.md there). Sold-out dishes have none.
     *
     * @var array<string, array<string, string>>
     */
    private const PHOTOS = [
        'demo-pizzeria-ardhi' => ['demo-menu-item-0' => 'margherita.jpg', 'demo-menu-item-1' => 'pepperoni.jpg', 'demo-menu-item-2' => 'vegetarian-pizza.jpg'],
        'demo-kuzhina-lisi' => ['demo-menu-item-1' => 'bean-stew.jpg', 'demo-menu-item-3' => 'stuffed-pepper.jpg', 'demo-menu-item-4' => 'house-salad.jpg'],
        'demo-furra-drita' => ['demo-menu-item-0' => 'cheese-pastry.jpg', 'demo-menu-item-3' => 'croissant.jpg', 'demo-menu-item-4' => 'fruit-tart.jpg'],
        'demo-laboratori-i-shpejte' => ['demo-menu-item-0' => 'classic-burger.jpg', 'demo-menu-item-3' => 'fries.jpg'],
        'demo-kafe-panorama' => ['demo-menu-item-1' => 'cappuccino.jpg', 'demo-menu-item-4' => 'croissant.jpg'],
    ];

    public static function photoDirectory(): string
    {
        return database_path('seeders/assets/demo-photos');
    }

    /**
     * @var array<string, array{name: string, min: int, max: int, choices: array<int, array{0: string, 1: int}>}>
     */
    private const GROUPS = [
        'portion' => [
            'name' => 'Demo portion',
            'min' => 1,
            'max' => 1,
            'choices' => [['Standard', 0], ['Large', 200], ['Small', -50]],
        ],
        'extras' => [
            'name' => 'Demo extras',
            'min' => 0,
            'max' => 2,
            'choices' => [['Extra cheese', 150], ['Mushrooms', 80], ['No added salt', 0]],
        ],
    ];

    public function run(): void
    {
        $branches = Branch::query()
            ->where('status', Branch::STATUS_ACTIVE)
            ->whereHas('restaurant', fn ($query) => $query->where('description', FoundationDemoSeeder::RESTAURANT_DESCRIPTION))
            ->with('restaurant')
            ->orderBy('id')
            ->get();

        foreach ($branches as $branch) {
            DB::transaction(function () use ($branch) {
                // Serialize repeat runs; an existing reserved namespace belongs to its current owner.
                Branch::whereKey($branch->id)->lockForUpdate()->firstOrFail();

                $existingCategory = MenuCategory::where('branch_id', $branch->id)
                    ->where('slug', self::CATEGORY_SLUG)
                    ->first();

                if ($existingCategory !== null && $existingCategory->name !== self::CATEGORY_NAME) {
                    return;
                }

                $items = self::MENUS[$branch->restaurant->slug] ?? null;
                if ($items === null) {
                    return;
                }

                $category = MenuCategory::firstOrCreate(
                    ['branch_id' => $branch->id, 'slug' => self::CATEGORY_SLUG],
                    ['name' => self::CATEGORY_NAME, 'description' => 'Fictional menu for development and demonstration.'],
                );
                $station = Station::firstOrCreate(
                    ['branch_id' => $branch->id, 'slug' => 'demo-menu-kitchen'],
                    ['name' => 'Demo preparation'],
                );

                $groups = [];
                foreach (self::GROUPS as $slug => $definition) {
                    $group = OptionGroup::firstOrCreate(
                        ['branch_id' => $branch->id, 'slug' => 'demo-menu-'.$slug],
                        ['name' => $definition['name']],
                    );

                    foreach ($definition['choices'] as $index => [$name, $delta]) {
                        OptionChoice::firstOrCreate(
                            ['option_group_id' => $group->id, 'slug' => 'demo-choice-'.$index],
                            ['name' => $name, 'price_delta_cents' => $delta, 'sort_order' => $index],
                        );
                    }

                    $groups[$slug] = $group;
                }

                foreach ($items as $index => $item) {
                    $product = Product::firstOrCreate(
                        ['branch_id' => $branch->id, 'slug' => $item['slug']],
                        [
                            'menu_category_id' => $category->id,
                            'station_id' => $station->id,
                            'name' => $item['name'],
                            'description' => 'Fictional demo item for the Sofra demonstration. Ingredients and allergens require restaurant verification.',
                            'price_cents' => $item['price'],
                            'prep_minutes' => $item['prep'],
                            'sort_order' => $index,
                            'is_available' => $item['available'] ?? true,
                        ],
                    );

                    $this->attachPhoto($branch, $product, self::PHOTOS[$branch->restaurant->slug][$item['slug']] ?? null);

                    foreach ($item['groups'] ?? [] as $sort => $groupSlug) {
                        $definition = self::GROUPS[$groupSlug];
                        ProductOptionGroup::firstOrCreate(
                            ['product_id' => $product->id, 'option_group_id' => $groups[$groupSlug]->id],
                            [
                                'branch_id' => $branch->id,
                                'min_selections' => $definition['min'],
                                'max_selections' => $definition['max'],
                                'sort_order' => $sort,
                            ],
                        );
                    }
                }
            });
        }
    }

    /**
     * Copy a committed demo photo into public storage, in the folder the menu
     * upload endpoint uses for this product. A photo already set is kept.
     */
    private function attachPhoto(Branch $branch, Product $product, ?string $file): void
    {
        if ($file === null || $product->image_path !== null) {
            return;
        }

        $source = self::photoDirectory().DIRECTORY_SEPARATOR.$file;
        if (! is_file($source)) {
            return;
        }

        $path = "menus/{$branch->id}/{$product->id}/demo-{$file}";
        Storage::disk('public')->put($path, file_get_contents($source));
        $product->forceFill(['image_path' => $path])->save();
    }
}
