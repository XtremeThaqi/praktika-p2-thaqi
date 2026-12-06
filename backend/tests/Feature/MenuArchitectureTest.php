<?php

namespace Tests\Feature;

use App\Models\Branch;
use App\Models\MenuCategory;
use App\Models\OptionChoice;
use App\Models\OptionGroup;
use App\Models\Product;
use App\Models\ProductOptionGroup;
use App\Models\StaffMembership;
use App\Models\Station;
use App\Models\User;
use App\Support\MenuAccess;
use App\Support\MenuPrice;
use Database\Seeders\FoundationDemoSeeder;
use Database\Seeders\MenuDemoSeeder;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

class MenuArchitectureTest extends TestCase
{
    use RefreshDatabase;

    public function test_sorting_is_stable_and_zero_total_is_valid(): void
    {
        $product = Product::factory()->create();
        $branch = $product->branch;
        $second = MenuCategory::factory()->create(['branch_id' => $branch->id, 'sort_order' => 0]);
        $this->assertSame([$product->menu_category_id, $second->id], $branch->menuCategories()->pluck('id')->all());
        $group = $this->assignment($product);
        $choice = OptionChoice::factory()->create(['option_group_id' => $group->id, 'price_delta_cents' => -800]);
        $this->assertSame(0, (new MenuPrice)->calculate($product->id, [$choice->id]));
        $group->update(['is_active' => false]);
        $this->assertSame(800, (new MenuPrice)->calculate($product->id, []));
    }

    public function test_unassigned_choice_from_the_same_branch_is_rejected(): void
    {
        $product = Product::factory()->create();
        $group = OptionGroup::factory()->create(['branch_id' => $product->branch_id]);
        $choice = OptionChoice::factory()->create(['option_group_id' => $group->id]);
        $this->expectException(ValidationException::class);
        (new MenuPrice)->calculate($product->id, [$choice->id]);
    }

    public function test_seeder_skips_missing_branches_and_existing_menu_namespaces(): void
    {
        Storage::fake('public');
        $this->seed(MenuDemoSeeder::class);
        $this->assertDatabaseCount('branches', 0);
        $this->assertDatabaseCount('products', 0);
        $this->seed(FoundationDemoSeeder::class);
        $branch = Branch::firstOrFail();
        $category = MenuCategory::factory()->create(['branch_id' => $branch->id, 'slug' => 'demo-menu-selection', 'name' => 'Existing owner menu']);
        $this->seed(MenuDemoSeeder::class);
        $this->assertSame('Existing owner menu', $category->fresh()->name);
        $this->assertSame(0, $branch->products()->count());
        $this->assertDatabaseCount('products', 30);
    }

    private function assignment(Product $product, int $min = 0, int $max = 2): OptionGroup
    {
        $group = OptionGroup::factory()->create(['branch_id' => $product->branch_id]);
        $product->optionGroups()->attach($group, ['branch_id' => $product->branch_id, 'min_selections' => $min, 'max_selections' => $max]);

        return $group;
    }

    public function test_relationships_and_integer_casts(): void
    {
        $product = Product::factory()->create();
        $station = Station::factory()->create(['branch_id' => $product->branch_id]);
        $product->update(['station_id' => $station->id]);
        $group = $this->assignment($product);
        $choice = OptionChoice::factory()->create(['option_group_id' => $group->id, 'price_delta_cents' => -50]);
        MenuCategory::factory()->create(['branch_id' => $product->branch_id]);
        $this->assertCount(2, $product->branch->menuCategories);
        $this->assertTrue($product->branch->products->contains($product));
        $this->assertTrue($product->branch->stations->contains($station));
        $this->assertTrue($product->branch->optionGroups->contains($group));
        $this->assertTrue($station->products->contains($product));
        $this->assertTrue($product->menuCategory->products->contains($product));
        $this->assertSame($product->branch_id, $product->menuCategory->branch_id);
        $this->assertSame($product->branch_id, $product->station->branch_id);
        $this->assertSame($group->id, $choice->optionGroup->id);
        $this->assertTrue($group->products->contains($product));
        $this->assertSame(0, $product->optionGroups->first()->pivot->min_selections);
        $this->assertSame(800, $product->price_cents);
        $this->assertSame(-50, $choice->price_delta_cents);
        $this->assertTrue($product->is_available);
        $this->assertFalse($product->branch->acceptsNewPickupOrders());
    }

    public static function scopedModels(): array
    {
        return array_map(fn ($m) => [$m], [MenuCategory::class, Station::class, Product::class, OptionGroup::class, OptionChoice::class]);
    }

    #[DataProvider('scopedModels')]
    public function test_scoped_slug_uniqueness(string $model): void
    {
        $first = $model::factory()->create(['slug' => 'same']);
        $model::factory()->create(['slug' => 'same']);
        $this->assertSame(2, $model::count());
        $attributes = $first->getAttributes();
        unset($attributes['id']);
        $this->expectException(QueryException::class);
        DB::table($first->getTable())->insert($attributes);
    }

    public static function foreignViolations(): array
    {
        return [['category'], ['station'], ['group'], ['duplicate'], ['missing-parent'], ['move-category'], ['move-station'], ['move-group']];
    }

    #[DataProvider('foreignViolations')]
    public function test_database_rejects_invalid_associations_even_without_model_events(string $case): void
    {
        $product = Product::factory()->create();
        $other = Branch::factory()->create(['restaurant_id' => $product->branch->restaurant_id]);
        $station = Station::factory()->create(['branch_id' => $product->branch_id]);
        $product->update(['station_id' => $station->id]);
        $group = $this->assignment($product);
        $foreignGroup = OptionGroup::factory()->create(['branch_id' => $other->id]);
        $foreignCategory = MenuCategory::factory()->create(['branch_id' => $other->id]);
        $foreignStation = Station::factory()->create(['branch_id' => $other->id]);
        $this->expectException(QueryException::class);
        match ($case) {
            'category' => DB::table('products')->where('id', $product->id)->update(['menu_category_id' => $foreignCategory->id]),
            'station' => DB::table('products')->where('id', $product->id)->update(['station_id' => $foreignStation->id]),
            'group' => DB::table('product_option_groups')->insert(['branch_id' => $product->branch_id, 'product_id' => $product->id, 'option_group_id' => $foreignGroup->id]),
            'duplicate' => DB::table('product_option_groups')->insert(['branch_id' => $product->branch_id, 'product_id' => $product->id, 'option_group_id' => $group->id]),
            'missing-parent' => DB::table('products')->where('id', $product->id)->update(['menu_category_id' => 99999999]),
            'move-category' => DB::table('menu_categories')->where('id', $product->menu_category_id)->update(['branch_id' => $other->id]),
            'move-station' => DB::table('stations')->where('id', $station->id)->update(['branch_id' => $other->id]),
            'move-group' => DB::table('option_groups')->where('id', $group->id)->update(['branch_id' => $other->id]),
        };
    }

    public static function invalidNumbers(): array
    {
        return [[Product::class, 'price_cents', -1], [Product::class, 'price_cents', 1000001], [Product::class, 'price_cents', 1.25], [Product::class, 'prep_minutes', -1], [Product::class, 'prep_minutes', 241], [OptionChoice::class, 'price_delta_cents', -1000001], [OptionChoice::class, 'price_delta_cents', 0.5], [ProductOptionGroup::class, 'min_selections', -1], [ProductOptionGroup::class, 'min_selections', 2], [ProductOptionGroup::class, 'max_selections', 21], [Station::class, 'sort_order', -1]];
    }

    #[DataProvider('invalidNumbers')]
    public function test_persistence_boundary_rejects_invalid_numbers(string $model, string $field, mixed $value): void
    {
        $record = $model::factory()->create();
        $this->expectException(ValidationException::class);
        $record->update([$field => $value]);
    }

    public function test_database_checks_reject_out_of_range_raw_values(): void
    {
        $product = Product::factory()->create();
        $group = $this->assignment($product);
        foreach ([['products', 'price_cents', -1], ['products', 'prep_minutes', 241], ['product_option_groups', 'min_selections', 3], ['product_option_groups', 'max_selections', 21]] as [$table, $field, $value]) {
            try {
                DB::table($table)->update([$field => $value]);
                $this->fail('CHECK accepted invalid value.');
            } catch (QueryException) {
                $this->assertTrue(true);
            }
        }
    }

    public function test_referenced_parents_cannot_be_deleted(): void
    {
        $product = Product::factory()->create();
        $station = Station::factory()->create(['branch_id' => $product->branch_id]);
        $product->update(['station_id' => $station->id]);
        $group = $this->assignment($product);
        OptionChoice::factory()->create(['option_group_id' => $group->id]);
        foreach ([$product->branch, $product->menuCategory, $station, $group, $product] as $record) {
            try {
                $record->delete();
                $this->fail('Referenced parent deleted.');
            } catch (QueryException) {
                $this->assertDatabaseHas($record->getTable(), ['id' => $record->id]);
            }
        }
    }

    public function test_price_uses_persisted_integer_values_and_supports_negative_and_free_modifiers(): void
    {
        $product = Product::factory()->create();
        $price = new MenuPrice;
        $this->assertSame(800, $price->calculate($product->id, []));
        $group = $this->assignment($product, 0, 4);
        $ids = [];
        foreach ([150, 80, 0, -50] as $delta) {
            $ids[] = OptionChoice::factory()->create(['option_group_id' => $group->id, 'price_delta_cents' => $delta])->id;
        }
        $this->assertSame(1030, $price->calculate($product->id, array_slice($ids, 0, 2)));
        $this->assertSame(980, $price->calculate($product->id, $ids));
        $product->price_cents = 1;
        $this->assertSame(800, $price->calculate($product->id, []));
        Product::whereKey($product->id)->update(['price_cents' => 900]);
        $this->assertSame(900, $price->calculate($product->id, []));
    }

    public static function invalidSelections(): array
    {
        return array_map(fn ($s) => [$s], ['required', 'maximum', 'unassigned', 'foreign', 'unavailable', 'duplicate', 'string-id', 'price-payload', 'negative', 'inactive-group', 'inactive-product', 'inactive-category']);
    }

    #[DataProvider('invalidSelections')]
    public function test_invalid_customizations_are_rejected(string $case): void
    {
        $product = Product::factory()->create();
        $group = $this->assignment($product, 1, 1);
        $choice = OptionChoice::factory()->create(['option_group_id' => $group->id]);
        $second = OptionChoice::factory()->create(['option_group_id' => $group->id]);
        $ids = [$choice->id];
        switch ($case) {
            case 'required': $ids = [];
                break;
            case 'maximum': $ids[] = $second->id;
                break;
            case 'duplicate': $ids[] = $choice->id;
                break;
            case 'string-id': $ids = [(string) $choice->id];
                break;
            case 'price-payload': $ids = ['price_cents' => 1];
                break;
            case 'unassigned': $ids = [999999];
                break;
            case 'foreign': $ids = [OptionChoice::factory()->create()->id];
                break;
            case 'unavailable': $choice->update(['is_available' => false]);
                break;
            case 'negative': $choice->update(['price_delta_cents' => -801]);
                break;
            case 'inactive-group': $group->update(['is_active' => false]);
                break;
            case 'inactive-product': $product->update(['is_available' => false]);
                break;
            case 'inactive-category': $product->menuCategory->update(['is_active' => false]);
                break;
        }
        $this->expectException(ValidationException::class);
        (new MenuPrice)->calculate($product->id, $ids);
    }

    public function test_menu_authorization_resolves_persisted_branch_and_denies_role_escalation(): void
    {
        $product = Product::factory()->create();
        $user = User::factory()->create();
        $membership = StaffMembership::factory()->create(['branch_id' => $product->branch_id, 'user_id' => $user->id, 'role' => 'manager']);
        $access = new MenuAccess;
        $access->authorizeManagement($user, $product);
        $this->assertTrue(true);
        $other = Product::factory()->create();
        $other->branch_id = $product->branch_id;
        foreach (['other', 'inactive', 'kitchen', 'pickup', 'customer'] as $case) {
            $membership->update(['is_active' => $case !== 'inactive', 'role' => in_array($case, ['kitchen', 'pickup']) ? $case : 'manager']);
            if ($case === 'customer') {
                $membership->update(['is_active' => false]);
            }
            try {
                $access->authorizeManagement($user, $case === 'other' ? $other : $product);
                $this->fail('Unauthorized menu access.');
            } catch (AuthorizationException $e) {
                $this->assertSame(404, $e->status());
            }
        }
        $user->forceFill(['is_platform_admin' => true])->save();
        $access->authorizeManagement($user, $other);
        $this->assertTrue(true);
    }

    public function test_menu_seeding_is_repeatable_preserves_edits_and_unrelated_data(): void
    {
        Storage::fake('public');
        $this->seed(FoundationDemoSeeder::class);
        $before = [];
        foreach (['restaurants', 'branches', 'staff_memberships', 'audit_logs', 'users'] as $table) {
            $before[$table] = DB::table($table)->orderBy('id')->get()->toJson();
        }
        $this->seed(MenuDemoSeeder::class);
        $product = Product::firstOrFail();
        $product->update(['price_cents' => 1234]);
        $this->seed(MenuDemoSeeder::class);
        foreach (['menu_categories' => 6, 'stations' => 12, 'products' => 36, 'option_groups' => 12, 'option_choices' => 36, 'product_option_groups' => 30] as $table => $count) {
            $this->assertDatabaseCount($table, $count);
        }
        $this->assertSame(1234, $product->fresh()->price_cents);
        foreach ($before as $table => $rows) {
            $this->assertSame($rows, DB::table($table)->orderBy('id')->get()->toJson());
        }
    }
}
