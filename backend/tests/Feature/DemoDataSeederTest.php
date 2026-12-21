<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Branch;
use App\Models\BusinessCategory;
use App\Models\OptionChoice;
use App\Models\OptionGroup;
use App\Models\Order;
use App\Models\OrderItem;
use App\Models\Payment;
use App\Models\PickupSlot;
use App\Models\PickupToken;
use App\Models\Product;
use App\Models\Restaurant;
use App\Models\StaffMembership;
use App\Models\User;
use App\Support\OpeningSchedule;
use Carbon\Carbon;
use Database\Seeders\FoundationDemoSeeder;
use Database\Seeders\MenuDemoSeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use PHPUnit\Framework\Attributes\DataProvider;
use RuntimeException;
use Tests\Support\TestDatabaseSafety;
use Tests\TestCase;

class DemoDataSeederTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->app->instance('env', 'local');
        // Demo photos are copied to the public disk; keep them out of the real storage folder.
        Storage::fake('public');
    }

    public function test_demo_dishes_get_committed_photos_that_survive_a_reseed(): void
    {
        $this->artisan('sofra:demo-seed')->assertSuccessful();

        $products = Product::where('slug', 'like', 'demo-menu-item-%')->with('branch.restaurant')->get();
        $withPhoto = $products->whereNotNull('image_path');
        $this->assertGreaterThanOrEqual(12, $withPhoto->count());
        $this->assertSame(5, $withPhoto->map(fn (Product $product) => $product->branch->restaurant_id)->unique()->count(), 'Every demo restaurant has photos.');
        foreach ($withPhoto as $product) {
            $this->assertTrue($product->is_available, "{$product->name} is sold out but has a photo.");
            $this->assertStringStartsWith("menus/{$product->branch_id}/{$product->id}/demo-", $product->image_path);
            Storage::disk('public')->assertExists($product->image_path);
            $this->assertSame(
                file_get_contents(MenuDemoSeeder::photoDirectory().'/'.substr(basename($product->image_path), 5)),
                Storage::disk('public')->get($product->image_path),
            );
        }
        $this->assertSame('Cappuccino', Product::whereHas('branch.restaurant', fn ($query) => $query->where('slug', 'demo-kafe-panorama'))->where('slug', 'demo-menu-item-1')->value('name'));

        $margherita = $withPhoto->first(fn (Product $product) => $product->name === 'Margherita');
        $menu = $this->getJson("/api/public/branches/{$margherita->branch_id}/menu")->assertOk()->json('data');
        $urls = collect($menu['categories'])->flatMap(fn ($category) => $category['products'])->pluck('image_url', 'id');
        $this->assertStringEndsWith($margherita->image_path, $urls[$margherita->id]);

        // A repeat run keeps the same files, and a photo a manager chose is never replaced.
        $before = $withPhoto->pluck('image_path', 'id')->all();
        $margherita->forceFill(['image_path' => "menus/{$margherita->branch_id}/{$margherita->id}/own.jpg"])->save();
        $this->artisan('sofra:demo-seed')->assertSuccessful();
        $after = Product::whereKey(array_keys($before))->pluck('image_path', 'id')->all();
        $this->assertSame("menus/{$margherita->branch_id}/{$margherita->id}/own.jpg", $after[$margherita->id]);
        unset($before[$margherita->id], $after[$margherita->id]);
        $this->assertEquals($before, $after);

        // After a fresh database the photos come back from the committed assets.
        Product::query()->update(['image_path' => null]);
        Storage::fake('public');
        $this->artisan('sofra:demo-seed')->assertSuccessful();
        $this->assertSame($withPhoto->count(), Product::whereNotNull('image_path')->count());
    }

    public function test_every_demo_restaurant_keeps_its_demo_label_and_every_dish_has_its_own_short_description(): void
    {
        $this->artisan('sofra:demo-seed')->assertSuccessful();

        $restaurants = FoundationDemoSeeder::demoRestaurants()->get();
        $this->assertCount(5, $restaurants);
        $this->assertCount(5, $restaurants->pluck('description')->unique());
        foreach ($restaurants as $restaurant) {
            $this->assertStringStartsWith('Demo ', $restaurant->name);
            $this->assertLessThanOrEqual(120, mb_strlen($restaurant->description));
        }

        $products = Product::where('slug', 'like', 'demo-menu-item-%')->with('branch')->get();
        $this->assertCount(36, $products);
        foreach ($products->groupBy('branch_id') as $branchProducts) {
            $this->assertCount($branchProducts->count(), $branchProducts->pluck('description')->unique(), 'Each dish on a menu has its own description.');
        }
        foreach ($products as $product) {
            $this->assertNotSame('', trim((string) $product->description));
            $this->assertLessThanOrEqual(120, mb_strlen($product->description));
        }

        $texts = collect([
            Restaurant::pluck('description'), Product::pluck('description'),
            DB::table('menu_categories')->pluck('description'), Branch::pluck('pickup_instructions'),
        ])->flatten()->filter()->implode(PHP_EOL);
        foreach (['development', 'testing', 'demonstration', 'Fictional demo item', 'require restaurant verification'] as $wording) {
            $this->assertStringNotContainsString($wording, $texts);
        }
    }

    public function test_a_database_seeded_with_the_old_wording_gets_the_new_copy_but_keeps_edits(): void
    {
        $this->artisan('sofra:demo-seed')->assertSuccessful();
        Restaurant::query()->update(['description' => FoundationDemoSeeder::LEGACY_RESTAURANT_DESCRIPTION]);
        Product::query()->update(['description' => 'Fictional demo item for the Sofra demonstration. Ingredients and allergens require restaurant verification.']);
        DB::table('menu_categories')->update(['description' => 'Fictional menu for development and demonstration.']);
        $edited = Product::where('slug', 'demo-menu-item-0')->firstOrFail();
        $edited->forceFill(['description' => 'Our own words for this dish.'])->save();
        $editedRestaurant = Restaurant::where('slug', 'demo-kafe-panorama')->firstOrFail();
        $editedRestaurant->forceFill(['description' => 'A cafe description the owner wrote.'])->save();

        $this->artisan('sofra:demo-seed')->assertSuccessful();

        $this->assertSame(0, Restaurant::where('description', FoundationDemoSeeder::LEGACY_RESTAURANT_DESCRIPTION)->count());
        $this->assertSame(0, Product::where('description', 'like', 'Fictional demo item%')->count());
        $this->assertSame(0, DB::table('menu_categories')->where('description', 'like', 'Fictional menu%')->count());
        $this->assertSame('Our own words for this dish.', $edited->fresh()->description);
        $this->assertSame('A cafe description the owner wrote.', $editedRestaurant->fresh()->description);
        $this->assertCount(5, FoundationDemoSeeder::demoRestaurants()->get(), 'An edited description does not stop a restaurant being recognised as demo data.');
    }

    public function test_dishes_menus_and_stations_have_natural_names_and_each_dish_has_a_fitting_station(): void
    {
        $this->artisan('sofra:demo-seed')->assertSuccessful();

        $products = Product::where('slug', 'like', 'demo-menu-item-%')->with(['branch.restaurant', 'station', 'menuCategory'])->get();
        $this->assertCount(36, $products);
        foreach ($products as $product) {
            $this->assertStringStartsNotWith('Demo', $product->name);
            $this->assertStringNotContainsString('sold out', $product->name);
            $this->assertSame('Menu', $product->menuCategory->name);
            $this->assertSame($product->branch_id, $product->station->branch_id);
        }
        $this->assertSame(['Extras', 'Portion'], OptionGroup::where('slug', 'like', 'demo-menu-%')->distinct()->orderBy('name')->pluck('name')->all());

        $stationOf = fn (string $restaurant, string $dish) => $products
            ->first(fn (Product $product) => $product->branch->restaurant->slug === $restaurant && $product->name === $dish)
            ->station->name;
        $this->assertSame('Pizza oven', $stationOf('demo-pizzeria-ardhi', 'Margherita'));
        $this->assertSame('Pizza oven', $stationOf('demo-pizzeria-ardhi', 'Garlic bread'));
        $this->assertSame('Grill', $stationOf('demo-kuzhina-lisi', 'Chicken plate'));
        $this->assertSame('Stove', $stationOf('demo-kuzhina-lisi', 'Traditional bean stew'));
        $this->assertSame('Salads', $stationOf('demo-kuzhina-lisi', 'House salad'));
        $this->assertSame('Bakery', $stationOf('demo-furra-drita', 'Cheese pastry'));
        $this->assertSame('Coffee bar', $stationOf('demo-furra-drita', 'Espresso'));
        $this->assertSame('Grill', $stationOf('demo-laboratori-i-shpejte', 'Classic burger'));
        $this->assertSame('Fryer', $stationOf('demo-laboratori-i-shpejte', 'Fries'));
        $this->assertSame('Drinks', $stationOf('demo-laboratori-i-shpejte', 'Milkshake'));
        $this->assertSame('Coffee bar', $stationOf('demo-kafe-panorama', 'Cappuccino'));
        $this->assertSame('Pastry counter', $stationOf('demo-kafe-panorama', 'Croissant'));

        $this->assertSame(0, DB::table('stations')->where('name', 'like', 'Demo%')->count());
        $this->assertSame(0, OrderItem::where('product_name_snapshot', 'like', 'Demo%')->orWhere('station_name_snapshot', 'like', 'Demo%')->count());
        $this->assertGreaterThan(0, OrderItem::count());
    }

    public function test_reasons_customers_and_staff_see_on_demo_orders_are_plain_words(): void
    {
        $this->artisan('sofra:demo-seed')->assertSuccessful();

        $reasons = collect([
            DB::table('order_status_history')->pluck('reason'),
            DB::table('ready_time_history')->pluck('reason'),
        ])->flatten()->filter()->values();

        $this->assertGreaterThanOrEqual(4, $reasons->count());
        foreach ($reasons as $reason) {
            $this->assertDoesNotMatchRegularExpression('/fixture|fictional|demo/i', $reason);
        }
    }

    public function test_demo_customers_start_with_their_order_updates_already_read(): void
    {
        $this->artisan('sofra:demo-seed')->assertSuccessful();

        $customer = User::where('email', 'customer-one@demo.sofra.invalid')->firstOrFail();
        $this->assertGreaterThan(0, $customer->notifications()->count());
        $this->assertSame(0, DB::table('notifications')->whereNull('read_at')->count());

        // A notification that is not about a seeded order is left alone by a rerun.
        $customer->notifications()->first()->forceFill(['read_at' => null, 'data' => ['order_id' => 999999]])->save();
        $this->artisan('sofra:demo-seed')->assertSuccessful();
        $this->assertSame(1, $customer->unreadNotifications()->count());
    }

    public function test_demo_customers_have_everyday_names_that_staff_see_on_order_cards(): void
    {
        $this->artisan('sofra:demo-seed')->assertSuccessful();

        $this->assertSame('Arta Krasniqi', User::where('email', 'customer-one@demo.sofra.invalid')->value('name'));
        $this->assertSame('Blerim Gashi', User::where('email', 'customer-two@demo.sofra.invalid')->value('name'));
        $customerNames = User::whereIn('id', Order::select('customer_id'))->pluck('name');
        $this->assertNotEmpty($customerNames);
        foreach ($customerNames as $name) {
            $this->assertDoesNotMatchRegularExpression('/demo|customer/i', $name);
        }

        // A database seeded with the old names gets the new ones; a name someone changed is kept.
        User::where('email', 'customer-one@demo.sofra.invalid')->update(['name' => 'Demo Customer One']);
        User::where('email', 'customer-two@demo.sofra.invalid')->update(['name' => 'Blerta']);
        $this->artisan('sofra:demo-seed')->assertSuccessful();
        $this->assertSame('Arta Krasniqi', User::where('email', 'customer-one@demo.sofra.invalid')->value('name'));
        $this->assertSame('Blerta', User::where('email', 'customer-two@demo.sofra.invalid')->value('name'));
    }

    public function test_a_database_seeded_with_the_old_demo_names_is_renamed_but_keeps_edits(): void
    {
        $this->artisan('sofra:demo-seed')->assertSuccessful();
        $natural = Product::where('slug', 'like', 'demo-menu-item-%')->pluck('name', 'id');
        $stationNames = Product::where('slug', 'like', 'demo-menu-item-%')->with('station')->get()->mapWithKeys(fn (Product $product) => [$product->id => $product->station->name]);

        // Recreate the old state: "Demo X" names, the "Demo menu — fictional" category
        // and one "Demo preparation" station per branch holding every dish.
        DB::table('menu_categories')->where('slug', 'demo-menu-selection')->update(['name' => 'Demo menu — fictional']);
        OptionGroup::where('slug', 'demo-menu-portion')->update(['name' => 'Demo portion']);
        OptionGroup::where('slug', 'demo-menu-extras')->update(['name' => 'Demo extras']);
        foreach (Product::where('slug', 'like', 'demo-menu-item-%')->get() as $product) {
            $main = DB::table('stations')->where('branch_id', $product->branch_id)->where('slug', 'demo-menu-kitchen')->value('id');
            $product->forceFill(['name' => 'Demo '.$product->name.($product->is_available ? '' : ' (sold out)'), 'station_id' => $main])->save();
        }
        DB::table('stations')->where('slug', 'demo-menu-kitchen')->update(['name' => 'Demo preparation']);
        $edited = Product::where('slug', 'demo-menu-item-0')->firstOrFail();
        $edited->forceFill(['name' => 'Our house special'])->save();

        $this->artisan('sofra:demo-seed')->assertSuccessful();

        $this->assertSame(['Menu'], DB::table('menu_categories')->where('slug', 'demo-menu-selection')->distinct()->pluck('name')->all());
        $this->assertSame(0, OptionGroup::where('name', 'like', 'Demo%')->count());
        $this->assertSame(0, DB::table('stations')->where('name', 'Demo preparation')->count());
        $this->assertSame('Our house special', $edited->fresh()->name);
        foreach (Product::where('slug', 'like', 'demo-menu-item-%')->whereKeyNot($edited->id)->get() as $product) {
            $this->assertSame($natural[$product->id], $product->name);
            $this->assertSame('Menu', $product->menuCategory->name);
        }
        foreach (Product::where('slug', 'like', 'demo-menu-item-%')->with('station')->get() as $product) {
            $this->assertSame($stationNames[$product->id], $product->station->name, 'Every dish moves from the old station to its own one.');
        }
    }

    public function test_a_restaurant_that_only_shares_a_demo_slug_is_never_treated_as_demo_data(): void
    {
        $category = BusinessCategory::factory()->create(['slug' => 'pizzeria', 'name' => 'Pizzeria']);
        $owner = Restaurant::factory()->create(['business_category_id' => $category->id, 'slug' => 'demo-pizzeria-ardhi', 'contact_email' => 'owner@example.com', 'description' => FoundationDemoSeeder::LEGACY_RESTAURANT_DESCRIPTION]);
        $before = $owner->fresh()->toJson();

        try {
            $this->artisan('sofra:demo-seed')->run();
            $this->fail('The seeder must refuse a reserved slug that belongs to someone else.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('belongs to a non-demo record', $exception->getMessage());
        }
        $this->assertSame(0, FoundationDemoSeeder::demoRestaurants()->count());
        $this->assertSame($before, $owner->fresh()->toJson(), 'Even the old demo wording does not make it demo data.');
        $this->assertSame(0, Product::count());
    }

    public function test_committed_demo_photos_are_small_and_credited(): void
    {
        $directory = MenuDemoSeeder::photoDirectory();
        $files = glob($directory.'/*.jpg');
        $this->assertCount(12, $files);
        $credits = file_get_contents($directory.'/CREDITS.md');
        foreach ($files as $file) {
            $this->assertLessThan(250 * 1024, filesize($file), basename($file));
            [$width, $height, $type] = getimagesize($file);
            $this->assertSame(IMAGETYPE_JPEG, $type);
            $this->assertLessThanOrEqual(1200, max($width, $height), basename($file));
            $this->assertStringContainsString('`'.basename($file).'`', $credits);
        }
        $this->assertSame(12, substr_count($credits, '| CC0 1.0 |'));
    }

    public function test_demo_command_refuses_to_run_outside_the_local_environment(): void
    {
        $this->app->instance('env', 'testing');

        $this->artisan('sofra:demo-seed')
            ->expectsOutput('This command is available only in the local environment.')
            ->assertFailed();

        $this->assertDatabaseCount('business_categories', 0);
        $this->assertDatabaseCount('restaurants', 0);
    }

    public function test_complete_demo_setup_meets_the_pdf_minimums(): void
    {
        $this->artisan('sofra:demo-seed')->assertSuccessful();

        $this->assertDatabaseCount('business_categories', 6);
        $this->assertDatabaseCount('restaurants', 5);
        $this->assertDatabaseCount('branches', 7);
        $this->assertDatabaseCount('users', 6);
        $this->assertDatabaseCount('staff_memberships', 14);
        // Seven days for every branch except the traditional kitchen, closed on Sundays.
        $this->assertDatabaseCount('opening_hours', 48);

        $this->assertSame(5, Restaurant::distinct('business_category_id')->count('business_category_id'));
        $this->assertSame(5, Restaurant::where('status', Restaurant::STATUS_APPROVED)->count());
        $this->assertSame(2, Restaurant::where('slug', 'demo-pizzeria-ardhi')->firstOrFail()->branches()->count());
        $this->assertSame(6, Branch::where('status', Branch::STATUS_ACTIVE)->count());
        $this->assertTrue(Branch::where('status', Branch::STATUS_ACTIVE)->get()
            ->every(fn (Branch $branch) => $branch->pickup_enabled && $branch->openingHours()->count() >= 6));

        $rolesByRestaurant = StaffMembership::with('branch.restaurant')->get()
            ->groupBy(fn (StaffMembership $membership) => $membership->branch->restaurant_id);
        $this->assertGreaterThanOrEqual(2, $rolesByRestaurant->count());
        $this->assertSame(
            [StaffMembership::ROLE_KITCHEN, StaffMembership::ROLE_MANAGER, StaffMembership::ROLE_PICKUP],
            StaffMembership::query()->distinct()->orderBy('role')->pluck('role')->all(),
        );

        $this->assertGreaterThanOrEqual(30, Product::count());
        $this->assertGreaterThanOrEqual(6, OptionGroup::count());
        $this->assertTrue(Product::where('is_available', true)->count() >= 30);
        $this->assertSame(6, Product::where('is_available', false)->count());
        $this->assertTrue(Product::where('is_available', true)->distinct()->count('prep_minutes') >= 4);
        $this->assertTrue(Product::where('is_available', true)->distinct()->count('price_cents') >= 6);

        $this->assertTrue(DB::table('product_option_groups')->where('min_selections', '>', 0)->exists());
        $this->assertTrue(DB::table('product_option_groups')->where('min_selections', 0)->where('max_selections', '>', 0)->exists());
        $this->assertTrue(OptionChoice::where('price_delta_cents', '>', 0)->exists());
        $this->assertTrue(OptionChoice::where('price_delta_cents', '<', 0)->exists());
    }

    public function test_discovery_offers_two_cities_with_a_restaurant_in_each(): void
    {
        $this->artisan('sofra:demo-seed')->assertSuccessful();

        $cities = $this->getJson('/api/public/branches')->assertOk()->json('meta.filters.cities');
        $this->assertSame(['Lipjan', 'Prishtinë'], array_column($cities, 'name'));
        foreach (['Lipjan', 'Prishtinë'] as $city) {
            $this->assertGreaterThanOrEqual(1, count($this->getJson('/api/public/branches?city='.rawurlencode($city))->assertOk()->json('data')), "{$city} has no restaurant to show.");
        }
        $this->assertSame('Prishtinë', Branch::where('slug', 'stacion')->firstOrFail()->city);
        $this->assertSame(6, Branch::where('city', 'Lipjan')->count());

        // A database seeded before the second city existed moves the branch on the next run.
        Branch::where('slug', 'stacion')->update(['city' => 'Lipjan']);
        $this->artisan('sofra:demo-seed')->assertSuccessful();
        $this->assertSame('Prishtinë', Branch::where('slug', 'stacion')->firstOrFail()->city);
    }

    public function test_demo_orders_cover_all_required_states_pickup_modes_and_validity_rules(): void
    {
        $this->artisan('sofra:demo-seed')->assertSuccessful();

        $orders = Order::with(['items', 'payment', 'pickupToken', 'statusHistory', 'readyTimeHistory'])->get();
        $this->assertGreaterThanOrEqual(15, $orders->count());
        $this->assertSame(18, $orders->count());

        foreach (Order::ALL_STATUSES as $status) {
            $this->assertTrue($orders->contains('status', $status), "Missing order status {$status}.");
        }

        $this->assertTrue($orders->contains('pickup_mode', 'asap'));
        $this->assertTrue($orders->contains('pickup_mode', 'scheduled'));
        $this->assertTrue($orders->contains(fn (Order $order) => $order->pickup_slot_id !== null));

        $overdue = $orders->first(fn (Order $order) => $order->status === Order::STATUS_PREPARING
            && $order->estimated_ready_at_utc !== null
            && $order->estimated_ready_at_utc->lt(now()->utc()));
        $this->assertNotNull($overdue, 'Expected an overdue preparing order.');
        $this->assertTrue($overdue->readyTimeHistory->isNotEmpty());

        $overdueHistory = $overdue->readyTimeHistory->sortBy('id')->last();
        $this->assertNotNull($overdueHistory);
        $this->assertTrue($overdueHistory->new_ready_at_utc->equalTo($overdue->estimated_ready_at_utc));
        $this->assertTrue($overdueHistory->previous_ready_at_utc->lt($overdueHistory->new_ready_at_utc));
        $this->assertTrue($overdueHistory->changed_at_utc->lte($overdueHistory->new_ready_at_utc));

        $extension = $orders->flatMap(fn (Order $order) => $order->readyTimeHistory)
            ->first(fn ($history) => str_contains((string) $history->reason, 'a little busier than expected'));
        $this->assertNotNull($extension, 'Expected a visible deadline extension fixture.');
        $this->assertTrue($extension->previous_ready_at_utc->lt($extension->new_ready_at_utc));

        foreach ($orders as $order) {
            $this->assertNotNull($order->payment, "Order {$order->id} has no payment.");
            $this->assertSame($order->total_cents, $order->items->sum('line_total_cents'));
            $this->assertSame($order->total_cents, $order->payment->amount_cents);
            $this->assertGreaterThanOrEqual(1, $order->items->count());
            $this->assertNotEmpty($order->statusHistory);
            $this->assertSame(1, $order->statusHistory->where('to_status', Order::STATUS_PENDING)->count());
            $this->assertNotNull($order->pickupToken);

            foreach ($order->items as $item) {
                $this->assertNotNull($item->product_name_snapshot);
                $this->assertSame($item->unit_price_cents * $item->quantity, $item->line_total_cents);
            }
        }

        foreach ($orders->where('status', Order::STATUS_READY) as $order) {
            $this->assertNotNull($order->packaging_confirmed_at_utc);
            $this->assertNotNull($order->packaging_confirmed_by);
            $this->assertTrue($order->items->every(fn (OrderItem $item) => $item->preparation_status === OrderItem::PREPARATION_COMPLETED));
        }

        foreach ($orders->where('status', Order::STATUS_COMPLETED) as $order) {
            $this->assertNotNull($order->completed_at_utc);
            $this->assertNotNull($order->completed_by);
            $this->assertSame(Payment::STATUS_PAID, $order->payment->status);
            $this->assertTrue($order->pickupToken->isUsed());
            $this->assertSame(1, $order->statusHistory->where('to_status', Order::STATUS_COMPLETED)->count());
            $this->assertTrue($order->items->every(fn (OrderItem $item) => $item->preparation_status === OrderItem::PREPARATION_COMPLETED));
        }

        foreach ($orders->where('status', Order::STATUS_CANCELLED) as $order) {
            if ($order->pickup_slot_id !== null) {
                $this->assertNotNull($order->capacity_released_at_utc);
            }
        }
        $this->assertTrue($orders->where('status', Order::STATUS_CANCELLED)
            ->contains(fn (Order $order) => $order->statusHistory->firstWhere('to_status', Order::STATUS_CANCELLED)?->reason !== null));
    }

    public function test_edge_cases_are_real_persisted_records(): void
    {
        $this->artisan('sofra:demo-seed')->assertSuccessful();

        $closed = Branch::whereHas('restaurant', fn ($query) => $query->where('slug', 'demo-kafe-panorama'))
            ->where('slug', 'oborr')
            ->firstOrFail();
        $this->assertSame(Branch::STATUS_SUSPENDED, $closed->status);
        $this->assertFalse($closed->pickup_enabled);

        $fullSlots = PickupSlot::whereColumn('reserved_count', 'capacity')->get();
        $this->assertCount(1, $fullSlots);
        $this->assertSame(1, $fullSlots->first()->capacity);
        $this->assertSame(1, $fullSlots->first()->reserved_count);

        $unavailable = Product::where('is_available', false)->get();
        $this->assertCount(6, $unavailable);
        $this->assertTrue($unavailable->every(fn (Product $product) => $product->menuCategory->is_active));

        $consumed = PickupToken::whereNotNull('used_at_utc')->with('order')->get();
        $this->assertCount(3, $consumed);
        $this->assertTrue($consumed->every(fn (PickupToken $token) => $token->order->status === Order::STATUS_COMPLETED));

        $pizzeriaCenter = Branch::whereHas('restaurant', fn ($query) => $query->where('slug', 'demo-pizzeria-ardhi'))
            ->where('slug', 'qender')
            ->firstOrFail();

        // The closed branch must be rejected by the real public API, not only
        // by its persisted status column.
        $this->getJson("/api/public/branches/{$closed->id}/menu")->assertNotFound();
        $listedBranchIds = collect($this->getJson('/api/public/branches?per_page=24')->assertOk()->json('data'))
            ->pluck('id');
        $this->assertNotContains($closed->id, $listedBranchIds);

        // The sold-out products must be labelled on the published menu and
        // rejected by the public cart quote that reuses MenuPrice.
        $menu = $this->getJson("/api/public/branches/{$pizzeriaCenter->id}/menu")->assertOk();
        $published = collect($menu->json('data.categories'))
            ->flatMap(fn (array $category) => $category['products'])
            ->pluck('is_available', 'slug');
        $this->assertFalse($published['demo-menu-item-5']);
        $this->assertTrue($published->filter()->isNotEmpty());

        $soldOut = Product::where('branch_id', $pizzeriaCenter->id)->where('slug', 'demo-menu-item-5')->firstOrFail();
        $quote = $this->postJson("/api/public/branches/{$pizzeriaCenter->id}/cart/quote", [
            'lines' => [[
                'id' => 'demo-sold-out',
                'product_id' => $soldOut->id,
                'choice_ids' => [],
                'quantity' => 1,
                'note' => null,
            ]],
        ])->assertOk();
        $this->assertFalse($quote->json('data.valid'));
        $this->assertStringContainsString('unavailable', (string) $quote->json('data.lines.0.reason'));

        // The full slot must report zero availability and reject a real
        // subsequent reservation through the order-placement endpoint.
        $fullSlot = $fullSlots->first();
        $slotBranch = $fullSlot->branch;
        $slotDate = $fullSlot->starts_at_utc->copy()->setTimezone($slotBranch->timezone)->toDateString();
        $slots = collect($this->getJson("/api/public/branches/{$slotBranch->id}/pickup-slots?date={$slotDate}")
            ->assertOk()
            ->json('data'));
        $matching = $slots->first(fn (array $slot) => Carbon::parse($slot['starts_at'])->utc()->equalTo($fullSlot->starts_at_utc));
        $this->assertNotNull($matching, 'The full slot is missing from the public availability response.');
        $this->assertFalse($matching['available']);
        $this->assertSame(0, $matching['remaining']);

        $customer = User::where('email', 'customer-two@demo.sofra.invalid')->firstOrFail();
        $product = Product::where('branch_id', $slotBranch->id)->where('slug', 'demo-menu-item-4')->firstOrFail();
        $this->actingAs($customer)->postJson('/api/orders', [
            'branch_id' => $slotBranch->id,
            'pickup_mode' => 'scheduled',
            'scheduled_slot_start' => $fullSlot->starts_at_utc->copy()->setTimezone($slotBranch->timezone)->toIso8601String(),
            'expected_total_cents' => $product->price_cents,
            'lines' => [[
                'product_id' => $product->id,
                'choice_ids' => [],
                'quantity' => 1,
                'note' => null,
            ]],
        ], ['Idempotency-Key' => 'demo-review-full-slot'])->assertStatus(409)->assertJsonPath('code', 'slot_full');

        $this->assertSame(18, Order::count());
        $this->assertSame(1, $fullSlot->fresh()->reserved_count);
    }

    /** @return array<string, array{string}> Late evening (after the pizzeria closes), before dawn and midday. */
    public static function seedingMoments(): array
    {
        return ['late evening' => ['2026-11-30 22:30:00'], 'before dawn' => ['2026-12-02 04:10:00'], 'midday' => ['2026-12-05 12:05:00']];
    }

    #[DataProvider('seedingMoments')]
    public function test_scheduled_slots_fall_inside_opening_hours_whenever_the_seeder_runs(string $moment): void
    {
        Carbon::setTestNow(Carbon::parse($moment, 'Europe/Belgrade'));
        try {
            $this->artisan('sofra:demo-seed')->assertSuccessful();
        } finally {
            Carbon::setTestNow();
        }

        $slots = PickupSlot::with('branch.openingHours')->get();
        $this->assertTrue($slots->isNotEmpty());
        $this->assertSame(1, PickupSlot::whereColumn('reserved_count', 'capacity')->count(), "Exactly one full slot when seeded at {$moment}.");
        foreach ($slots as $slot) {
            $start = $slot->starts_at_utc->copy()->setTimezone($slot->branch->timezone);
            $end = $start->copy()->addMinutes($slot->branch->slot_interval_minutes);
            $inside = $slot->branch->openingHours->where('weekday', $start->dayOfWeekIso)->contains(function ($hour) use ($start, $end, $slot) {
                $open = Carbon::parse($start->toDateString().' '.$hour->opens_at, $slot->branch->timezone);
                $close = Carbon::parse($start->toDateString().' '.$hour->closes_at, $slot->branch->timezone);
                if ($hour->closes_next_day) {
                    $close->addDay();
                }

                return $start->gte($open) && $end->lte($close);
            });
            $this->assertTrue($inside, "Slot at {$start} (seeded at {$moment}) is outside the branch's hours.");
        }
    }

    public function test_the_demo_has_one_administrator_without_a_usable_password(): void
    {
        $this->artisan('sofra:demo-seed')->assertSuccessful();

        $admin = User::where('email', 'admin@demo.sofra.invalid')->firstOrFail();
        $this->assertTrue($admin->is_platform_admin);
        $this->assertSame(1, User::where('is_platform_admin', true)->count());
        // Unusable until sofra:demo-passwords: not empty, not a known value.
        $this->assertNotEmpty($admin->password);
        foreach (['', 'password', 'admin', 'DemoPassword123!'] as $guess) {
            $this->assertFalse(Hash::check($guess, $admin->password));
        }
        $this->assertDatabaseHas('audit_logs', ['subject_type' => 'user', 'subject_id' => $admin->id, 'action' => 'administrator_provisioned_demo']);
        $this->assertFalse(StaffMembership::where('user_id', $admin->id)->exists(), 'The administrator works across restaurants, not as branch staff.');

        // A second run neither duplicates the account nor its audit entry.
        $this->artisan('sofra:demo-seed')->assertSuccessful();
        $this->assertSame(1, User::where('email', 'admin@demo.sofra.invalid')->count());
        $this->assertSame(1, AuditLog::where('action', 'administrator_provisioned_demo')->count());
    }

    public function test_the_reserved_admin_address_is_never_promoted_from_another_account(): void
    {
        $someone = User::factory()->create(['email' => 'admin@demo.sofra.invalid']);

        try {
            $this->artisan('sofra:demo-seed')->run();
            $this->fail('Seeding must stop when the reserved administrator address belongs to another account.');
        } catch (RuntimeException $exception) {
            $this->assertStringContainsString('reserved demo administrator address', $exception->getMessage());
        }

        $this->assertFalse($someone->fresh()->is_platform_admin);
        $this->assertSame(0, User::where('is_platform_admin', true)->count());
    }

    public function test_varied_demo_hours_change_who_is_open_through_the_day(): void
    {
        $this->artisan('sofra:demo-seed')->assertSuccessful();
        $schedule = app(OpeningSchedule::class);
        $openAt = fn (string $moment) => Branch::with(['restaurant', 'openingHours'])->where('status', Branch::STATUS_ACTIVE)->get()
            ->filter(fn (Branch $branch) => $schedule->isOpenAt($branch->openingHours, $branch->timezone, Carbon::parse($moment, 'Europe/Belgrade')))
            ->map(fn (Branch $branch) => $branch->restaurant->name.' · '.$branch->name)
            ->sort()->values()->all();

        // Wednesday 2026-12-09.
        $this->assertSame(['Demo Furra Drita · Qendër', 'Demo Kafe Panorama · Qendër', 'Demo Laboratori i Shpejtë · Qendër'], $openAt('2026-12-09 10:00'));
        $this->assertSame(['Demo Kafe Panorama · Qendër', 'Demo Kuzhina Lisi · Qendër', 'Demo Laboratori i Shpejtë · Qendër', 'Demo Pizzeria Ardhi · Qendër', 'Demo Pizzeria Ardhi · Stacion'], $openAt('2026-12-09 15:00'));
        $this->assertSame(['Demo Kuzhina Lisi · Qendër', 'Demo Laboratori i Shpejtë · Qendër', 'Demo Pizzeria Ardhi · Qendër', 'Demo Pizzeria Ardhi · Stacion'], $openAt('2026-12-09 21:00'));
        // Past midnight only the fast-food branch is still open; before dawn nothing is.
        $this->assertSame(['Demo Laboratori i Shpejtë · Qendër'], $openAt('2026-12-10 00:30'));
        $this->assertSame([], $openAt('2026-12-10 04:00'));
        // Sunday: the traditional kitchen is closed all day.
        $this->assertNotContains('Demo Kuzhina Lisi · Qendër', $openAt('2026-12-13 15:00'));
    }

    public function test_old_round_the_clock_demo_hours_are_replaced_but_edited_hours_are_kept(): void
    {
        $this->artisan('sofra:demo-seed')->assertSuccessful();
        $bakery = Branch::whereHas('restaurant', fn ($query) => $query->where('slug', 'demo-furra-drita'))->firstOrFail();
        $cafe = Branch::whereHas('restaurant', fn ($query) => $query->where('slug', 'demo-kafe-panorama'))->where('slug', 'qender')->firstOrFail();

        // The bakery still has the set earlier demo versions generated; a manager edited the cafe.
        $bakery->openingHours()->delete();
        foreach (range(1, 7) as $weekday) {
            $bakery->openingHours()->create(['weekday' => $weekday, 'opens_at' => '00:00', 'closes_at' => '23:59', 'closes_next_day' => false]);
        }
        $cafe->openingHours()->delete();
        $cafe->openingHours()->create(['weekday' => 1, 'opens_at' => '08:00', 'closes_at' => '16:00', 'closes_next_day' => false]);

        $this->artisan('sofra:demo-seed')->assertSuccessful();

        $this->assertSame('06:00', substr($bakery->openingHours()->where('weekday', 1)->value('opens_at'), 0, 5));
        $this->assertSame(1, $cafe->openingHours()->count());
        $this->assertSame('08:00', substr($cafe->openingHours()->value('opens_at'), 0, 5));
    }

    public function test_two_consecutive_runs_are_idempotent_and_preserve_non_demo_records(): void
    {
        $category = BusinessCategory::factory()->create(['slug' => 'independent-cafe', 'name' => 'Independent Cafe']);
        $restaurant = Restaurant::factory()->create([
            'business_category_id' => $category->id,
            'slug' => 'independent-restaurant',
            'name' => 'Independent Restaurant',
            'description' => 'A manually created record outside the demo namespace.',
        ]);
        $branch = Branch::factory()->create([
            'restaurant_id' => $restaurant->id,
            'slug' => 'independent-branch',
            'name' => 'Independent Branch',
        ]);
        $user = User::factory()->create(['email' => 'independent@example.com']);
        $untouched = [
            'category' => $category->fresh()->toJson(),
            'restaurant' => $restaurant->fresh()->toJson(),
            'branch' => $branch->fresh()->toJson(),
            'user' => $user->fresh()->toJson(),
        ];

        $this->artisan('sofra:demo-seed')->assertSuccessful();

        $tables = ['business_categories', 'restaurants', 'branches', 'users', 'audit_logs', 'staff_memberships', 'menu_categories',
            'stations', 'option_groups', 'option_choices', 'products', 'product_option_groups', 'orders',
            'order_items', 'order_item_options', 'order_status_history', 'ready_time_history',
            'order_item_preparation_events', 'payments', 'pickup_tokens', 'pickup_slots', 'idempotency_keys', 'notifications'];
        $first = [];
        foreach ($tables as $table) {
            $first[$table] = DB::table($table)->count();
        }
        $completionRows = DB::table('order_status_history')->where('to_status', Order::STATUS_COMPLETED)->count();
        $usedTokens = DB::table('pickup_tokens')->whereNotNull('used_at_utc')->count();
        $completedOrders = Order::where('status', Order::STATUS_COMPLETED)->count();

        $this->artisan('sofra:demo-seed')->assertSuccessful();

        foreach ($tables as $table) {
            $this->assertSame($first[$table], DB::table($table)->count(), "Table {$table} changed on a repeat run.");
        }
        $this->assertSame($completionRows, DB::table('order_status_history')->where('to_status', Order::STATUS_COMPLETED)->count());
        $this->assertSame($usedTokens, DB::table('pickup_tokens')->whereNotNull('used_at_utc')->count());
        $this->assertSame($completedOrders, Order::where('status', Order::STATUS_COMPLETED)->count());
        $this->assertSame($completionRows, $completedOrders);

        foreach ($untouched as $key => $json) {
            $this->assertSame($json, match ($key) {
                'category' => $category->fresh()->toJson(),
                'restaurant' => $restaurant->fresh()->toJson(),
                'branch' => $branch->fresh()->toJson(),
                'user' => $user->fresh()->toJson(),
            });
        }
    }

    public function test_existing_test_database_safety_guard_still_rejects_unsafe_targets(): void
    {
        $safe = [
            'default' => 'sqlite',
            'connections' => ['sqlite' => ['driver' => 'sqlite', 'database' => ':memory:']],
        ];
        TestDatabaseSafety::assertSafe($safe);
        $this->assertTrue(true);

        foreach ([
            ['default' => 'mysql', 'connections' => ['mysql' => ['driver' => 'mysql', 'database' => 'praktika_p2', 'host' => '127.0.0.1']]],
            ['default' => 'mysql', 'connections' => ['mysql' => ['driver' => 'mysql', 'database' => 'praktika_p2_test', 'host' => '127.0.0.1', 'url' => 'mysql://unsafe']]],
            ['default' => 'sqlite', 'connections' => ['sqlite' => ['driver' => 'sqlite', 'database' => ':memory:', 'read' => []]]],
        ] as $unsafe) {
            try {
                TestDatabaseSafety::assertSafe($unsafe);
                $this->fail('Unsafe database configuration was accepted.');
            } catch (RuntimeException) {
                $this->assertTrue(true);
            }
        }
    }
}
