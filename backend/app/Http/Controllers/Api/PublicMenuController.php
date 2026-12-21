<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Branch;
use App\Models\BusinessCategory;
use App\Models\MenuCategory;
use App\Models\OptionGroup;
use App\Models\Product;
use App\Models\Restaurant;
use App\Support\OpeningSchedule;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;

class PublicMenuController extends Controller
{
    /**
     * Publicly discoverable branches with at least one published, available product.
     *
     * Optional filters: search (restaurant, branch, city or dish), category (an
     * active business category slug), city (exact), open_now (only branches open
     * at this moment by their own hours and timezone) and sort (name, dishes).
     * meta.filters lists every category and city that has a discoverable branch,
     * each counted under the other active filters, so a choice never leads to
     * a surprise empty page. With featured=1 the response also carries the home
     * page's featured dishes (see featuredDishes), so it needs no menu requests.
     */
    public function branches(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'search' => ['sometimes', 'string', 'max:100'],
            'category' => ['sometimes', 'string', 'max:120', 'regex:/^[a-z0-9-]+$/'],
            'city' => ['sometimes', 'string', 'max:120'],
            'sort' => ['sometimes', 'string', Rule::in(['name', 'dishes'])],
            'open_now' => ['sometimes', 'boolean'],
            'page' => ['sometimes', 'integer', 'min:1'],
            'per_page' => ['sometimes', 'integer', 'between:1,24'],
            'featured' => ['sometimes', 'boolean'],
        ]);
        $filters = array_map(fn ($value) => is_string($value) ? trim($value) : $value, $filters);
        $schedule = app(OpeningSchedule::class);
        $now = now();
        // Opening hours are evaluated in PHP (per-branch timezone, overnight shifts),
        // so the open branches are found first. They filter the page with open_now
        // (a plain whereIn, so pagination totals stay exact) and always sort first.
        $openIds = $this->filteredBranches([])
            ->select('branches.id', 'branches.timezone')
            ->with('openingHours')
            ->get()
            ->filter(fn (Branch $branch) => $schedule->isOpenAt($branch->openingHours, $branch->timezone, $now) === true)
            ->pluck('id')
            ->map(fn ($id) => (int) $id)
            ->all();
        if ($request->boolean('open_now')) {
            $filters['open_ids'] = $openIds;
        }

        $query = $this->filteredBranches($filters)
            ->select('branches.*')
            ->with([
                'restaurant:id,name,slug,description,business_category_id',
                'restaurant.businessCategory:id,name,slug,is_active',
                'openingHours' => fn ($hours) => $hours->orderBy('weekday')->orderBy('opens_at'),
            ])
            ->withCount(['products as available_products_count' => fn (Builder $products) => $this->availableProducts($products)])
            // The card photo: the first orderable dish with a photo, in menu order. A
            // correlated subquery, so the photo comes with the branch row, not per branch.
            ->addSelect(['cover_image_path' => $this->availableProducts(Product::query())
                ->select('products.image_path')
                ->join('menu_categories as cover_categories', 'cover_categories.id', '=', 'products.menu_category_id')
                ->whereColumn('products.branch_id', 'branches.id')
                ->whereNotNull('products.image_path')
                ->where('products.image_path', '!=', '')
                ->orderBy('cover_categories.sort_order')
                ->orderBy('cover_categories.id')
                ->orderBy('products.sort_order')
                ->orderBy('products.id')
                ->limit(1)]);

        if ($openIds !== []) {
            // Whole numbers from the database, so they are safe to inline.
            $query->orderByRaw('CASE WHEN branches.id IN ('.implode(',', $openIds).') THEN 0 ELSE 1 END');
        }
        if (($filters['sort'] ?? 'name') === 'dishes') {
            $query->orderByDesc('available_products_count');
        }

        $page = $query
            ->orderBy('restaurants.name')
            ->orderBy('branches.name')
            ->orderBy('branches.id')
            ->paginate($filters['per_page'] ?? 12);

        $extra = $request->boolean('featured') ? ['featured' => $this->featuredDishes($page->getCollection(), $openIds)] : [];

        return response()->json([
            ...$extra,
            'data' => $page->getCollection()->map(fn (Branch $branch) => [
                'id' => $branch->id,
                'name' => $branch->name,
                'slug' => $branch->slug,
                'address_line_1' => $branch->address_line_1,
                'city' => $branch->city,
                'restaurant' => [
                    ...$branch->restaurant->only(['id', 'name', 'slug', 'description']),
                    'business_category' => $branch->restaurant->businessCategory?->is_active
                        ? $branch->restaurant->businessCategory->only(['slug', 'name'])
                        : null,
                ],
                'available_products_count' => $branch->available_products_count,
                'cover_image_url' => $branch->cover_image_path ? Storage::disk('public')->url($branch->cover_image_path) : null,
                'timezone' => $branch->timezone,
                'opening_hours' => $branch->openingHours->map(fn ($hour) => [
                    'weekday' => $hour->weekday,
                    'opens_at' => substr($hour->opens_at, 0, 5),
                    'closes_at' => substr($hour->closes_at, 0, 5),
                    'closes_next_day' => $hour->closes_next_day,
                ])->values(),
                // True or false from the branch's own hours; null when they are not known.
                'open_now' => $schedule->isOpenAt($branch->openingHours, $branch->timezone, $now),
            ])->values(),
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'total' => $page->total(),
                'filters' => [
                    'categories' => $this->categoryOptions($filters),
                    'cities' => $this->cityOptions($filters),
                ],
            ],
        ]);
    }

    /**
     * Discoverable branches with the given filters applied, except the ones named
     * in $except. Joined to restaurants; no columns selected yet.
     *
     * @param  array<string, mixed>  $filters
     * @param  list<string>  $except
     */
    private function filteredBranches(array $filters, array $except = []): Builder
    {
        $query = Branch::query()
            ->join('restaurants', 'restaurants.id', '=', 'branches.restaurant_id')
            ->where('branches.status', Branch::STATUS_ACTIVE)
            ->where('restaurants.status', Restaurant::STATUS_APPROVED)
            ->whereHas('products', fn (Builder $products) => $this->availableProducts($products));

        if (! empty($filters['search']) && ! in_array('search', $except, true)) {
            $term = '%'.addcslashes($filters['search'], '%_\\').'%';
            $query->where(function (Builder $search) use ($term) {
                $search->where('branches.name', 'like', $term)
                    ->orWhere('branches.city', 'like', $term)
                    ->orWhere('restaurants.name', 'like', $term)
                    // Dish names count only for dishes a customer could order right now.
                    // An EXISTS subquery, so a branch with several matching dishes is listed once.
                    ->orWhereHas('products', fn (Builder $products) => $this->availableProducts($products)
                        ->where('products.name', 'like', $term));
            });
        }

        if (! empty($filters['category']) && ! in_array('category', $except, true)) {
            $query->whereIn('restaurants.business_category_id', BusinessCategory::query()
                ->select('id')
                ->where('slug', $filters['category'])
                ->where('is_active', true));
        }

        if (! empty($filters['city']) && ! in_array('city', $except, true)) {
            $query->where('branches.city', $filters['city']);
        }

        if (isset($filters['open_ids'])) {
            $query->whereIn('branches.id', $filters['open_ids']);
        }

        return $query;
    }

    /**
     * Every active category with a discoverable branch, counted under the other filters.
     *
     * @param  array<string, mixed>  $filters
     * @return list<array{slug: string, name: string, count: int}>
     */
    private function categoryOptions(array $filters): array
    {
        $counted = fn (Builder $query) => $query
            ->join('business_categories', 'business_categories.id', '=', 'restaurants.business_category_id')
            ->where('business_categories.is_active', true)
            ->groupBy('business_categories.slug', 'business_categories.name')
            ->selectRaw('business_categories.slug as slug, business_categories.name as name, count(*) as branches_count')
            ->toBase()
            ->get();

        $counts = $counted($this->filteredBranches($filters, ['category']))->pluck('branches_count', 'slug');

        return $counted($this->filteredBranches([]))
            ->sortBy('name', SORT_NATURAL | SORT_FLAG_CASE)
            ->map(fn ($row) => ['slug' => $row->slug, 'name' => $row->name, 'count' => (int) ($counts[$row->slug] ?? 0)])
            ->values()
            ->all();
    }

    /**
     * Every city with a discoverable branch, counted under the other filters.
     *
     * @param  array<string, mixed>  $filters
     * @return list<array{name: string, count: int}>
     */
    private function cityOptions(array $filters): array
    {
        $counted = fn (Builder $query) => $query
            ->groupBy('branches.city')
            ->selectRaw('branches.city as name, count(*) as branches_count')
            ->toBase()
            ->get();

        $counts = $counted($this->filteredBranches($filters, ['city']))->pluck('branches_count', 'name');

        return $counted($this->filteredBranches([]))
            ->sortBy('name', SORT_NATURAL | SORT_FLAG_CASE)
            ->map(fn ($row) => ['name' => $row->name, 'count' => (int) ($counts[$row->name] ?? 0)])
            ->values()
            ->all();
    }

    /**
     * One eligible branch's published menu. Only customer-facing fields are returned.
     */
    public function show(Branch $branch): JsonResponse
    {
        $branch->load('restaurant:id,name,slug,description,status');

        abort_unless(
            $branch->status === Branch::STATUS_ACTIVE
                && $branch->restaurant?->status === Restaurant::STATUS_APPROVED,
            404
        );

        $branch->load(['openingHours' => fn ($hours) => $hours->orderBy('weekday')->orderBy('opens_at')]);

        $categories = MenuCategory::query()
            ->where('branch_id', $branch->id)
            ->where('is_active', true)
            // Sold-out dishes stay on the menu, labelled, so customers can see what the
            // restaurant serves; a category is shown while it has any dish at all.
            ->whereHas('products')
            ->with(['products' => fn ($products) => $products
                ->with(['optionGroups' => fn ($groups) => $groups
                    ->with(['choices' => fn ($choices) => $choices->where('is_available', true)])])])
            ->orderBy('sort_order')
            ->orderBy('id')
            ->get();

        $publicCategories = $categories
            ->map(fn (MenuCategory $category) => $this->category($category))
            ->values();

        return response()->json([
            'data' => [
                'restaurant' => [
                    ...$branch->restaurant->only(['id', 'name', 'slug', 'description']),
                    'branches' => $this->restaurantBranches($branch),
                ],
                'branch' => [
                    'id' => $branch->id,
                    'name' => $branch->name,
                    'slug' => $branch->slug,
                    'address_line_1' => $branch->address_line_1,
                    'address_line_2' => $branch->address_line_2,
                    'city' => $branch->city,
                    'postal_code' => $branch->postal_code,
                    'contact_phone' => $branch->contact_phone,
                    'timezone' => $branch->timezone,
                    'opening_hours' => $branch->openingHours->map(fn ($hour) => [
                        'weekday' => $hour->weekday,
                        'opens_at' => substr($hour->opens_at, 0, 5),
                        'closes_at' => substr($hour->closes_at, 0, 5),
                        'closes_next_day' => $hour->closes_next_day,
                    ])->values(),
                    // How many days ahead a pickup time can be booked; the slots endpoint returns none beyond it.
                    'advance_booking_days' => (int) $branch->advance_booking_days,
                ],
                'categories' => $publicCategories,
            ],
        ]);
    }

    /**
     * The restaurant's branches a customer can switch between: the ones discovery
     * would list, plus the branch being viewed. Only public fields are returned.
     *
     * @return list<array{id: int, name: string, slug: string, city: string, open_now: bool|null}>
     */
    private function restaurantBranches(Branch $current): array
    {
        $schedule = app(OpeningSchedule::class);
        $now = now();

        $branches = $this->filteredBranches([])
            ->where('branches.restaurant_id', $current->restaurant_id)
            ->select('branches.id', 'branches.name', 'branches.slug', 'branches.city', 'branches.timezone')
            ->with('openingHours')
            ->get();
        if (! $branches->contains('id', $current->id)) {
            // The viewed branch is already known to be public, even with no dishes left today.
            $branches->push($current);
        }

        return $branches
            ->sortBy(fn (Branch $branch) => [$branch->name, $branch->id])
            ->map(fn (Branch $branch) => [
                'id' => $branch->id,
                'name' => $branch->name,
                'slug' => $branch->slug,
                'city' => $branch->city,
                'open_now' => $schedule->isOpenAt($branch->openingHours, $branch->timezone, $now),
            ])
            ->values()
            ->all();
    }

    // One dish from each of the first four branches, with a photo when it has one; dishes with a photo come first.
    /**
     * One dish from each of the first four branches. Open restaurants come first,
     * so the home page's big dish can be ordered now; then dishes with a photo.
     *
     * @param  list<int>  $openIds
     */
    private function featuredDishes(Collection $branches, array $openIds = []): array
    {
        $branches = $branches->take(4);
        $dishes = $this->availableProducts(Product::query())
            ->join('menu_categories as featured_categories', 'featured_categories.id', '=', 'products.menu_category_id')
            ->whereIn('products.branch_id', $branches->pluck('id'))
            ->select('products.id', 'products.name', 'products.price_cents', 'products.image_path', 'products.branch_id')
            ->addSelect(['featured_categories.id as category_id', 'featured_categories.name as category_name'])
            ->orderBy('featured_categories.sort_order')
            ->orderBy('featured_categories.id')
            ->orderBy('products.sort_order')
            ->orderBy('products.id')
            ->get()
            ->groupBy('branch_id');

        $ranked = [[], [], [], []];
        foreach ($branches as $branch) {
            $menu = $dishes->get($branch->id);
            if ($menu === null) {
                continue;
            }
            $dish = $menu->first(fn (Product $product) => filled($product->image_path)) ?? $menu->first();
            $entry = [
                'branch_id' => $branch->id,
                'category' => ['id' => $dish->category_id, 'name' => $dish->category_name],
                'product' => [
                    'id' => $dish->id,
                    'name' => $dish->name,
                    'price_cents' => $dish->price_cents,
                    'image_url' => filled($dish->image_path) ? Storage::disk('public')->url($dish->image_path) : null,
                ],
            ];
            $ranked[(in_array($branch->id, $openIds, true) ? 0 : 2) + (filled($dish->image_path) ? 0 : 1)][] = $entry;
        }

        return array_merge(...$ranked);
    }

    private function availableProducts(Builder $query): Builder
    {
        return $query
            ->where('is_available', true)
            ->whereHas('menuCategory', fn (Builder $categories) => $categories->where('is_active', true))
            ->whereDoesntHave('optionGroups', function (Builder $groups) {
                // A required customization that cannot be chosen makes the dish unserviceable,
                // matching the filtering applied when the published menu is assembled.
                $groups->where('product_option_groups.min_selections', '>', 0)
                    ->where(function (Builder $unsatisfiable) {
                        $unsatisfiable->where('option_groups.is_active', false)
                            ->orWhereRaw(
                                '(select count(*) from option_choices where option_choices.option_group_id = option_groups.id and option_choices.is_available = 1) < product_option_groups.min_selections'
                            );
                    });
            });
    }

    private function category(MenuCategory $category): array
    {
        return [
            'id' => $category->id,
            'name' => $category->name,
            'slug' => $category->slug,
            'description' => $category->description,
            'products' => $category->products
                ->map(fn (Product $product) => $this->product($product))
                ->values()
                ->all(),
        ];
    }

    private function product(Product $product): array
    {
        $serviceable = true;
        foreach ($product->optionGroups as $group) {
            if ($group->pivot->min_selections > 0
                && (! $group->is_active || $group->choices->count() < $group->pivot->min_selections)) {
                // A required customization cannot be satisfied, so the dish cannot be
                // ordered today: it is shown as sold out, like an unavailable dish.
                $serviceable = false;
            }
        }

        return [
            'id' => $product->id,
            'name' => $product->name,
            'slug' => $product->slug,
            'description' => $product->description,
            'ingredients' => $product->ingredients,
            'allergens' => $product->allergens,
            'price_cents' => $product->price_cents,
            'prep_minutes' => $product->prep_minutes,
            'image_url' => $product->image_path ? Storage::disk('public')->url($product->image_path) : null,
            // false means sold out: listed and labelled, but the cart quote and order refuse it.
            'is_available' => $product->is_available && $serviceable,
            'groups' => $product->optionGroups
                ->filter(fn (OptionGroup $group) => $group->is_active
                    && $group->pivot->max_selections > 0
                    && $group->choices->isNotEmpty())
                ->map(fn (OptionGroup $group) => [
                    'id' => $group->id,
                    'name' => $group->name,
                    'slug' => $group->slug,
                    'description' => $group->description,
                    'min_selections' => $group->pivot->min_selections,
                    'max_selections' => $group->pivot->max_selections,
                    'choices' => $group->choices->map(fn ($choice) => [
                        'id' => $choice->id,
                        'name' => $choice->name,
                        'slug' => $choice->slug,
                        'price_delta_cents' => $choice->price_delta_cents,
                    ])->values()->all(),
                ])
                ->values()
                ->all(),
        ];
    }
}
