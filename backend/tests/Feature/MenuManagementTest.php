<?php

namespace Tests\Feature;

use App\Models\AuditLog;
use App\Models\Branch;
use App\Models\MenuCategory;
use App\Models\OptionGroup;
use App\Models\Product;
use App\Models\StaffMembership;
use App\Models\Station;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

class MenuManagementTest extends TestCase
{
    use RefreshDatabase;

    private function png(string $name = 'dish.png', int $padding = 0): UploadedFile
    {
        $pixel = base64_decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/lXcAAAAASUVORK5CYII=');

        return UploadedFile::fake()->createWithContent($name, $pixel.str_repeat('x', $padding));
    }

    private function staff(Branch $branch, string $role = 'manager', bool $active = true): User
    {
        $user = User::factory()->create();
        StaffMembership::factory()->create(['branch_id' => $branch->id, 'user_id' => $user->id, 'role' => $role, 'is_active' => $active]);

        return $user;
    }

    private function url(Branch $branch, string $suffix): string
    {
        return "/api/manage/branches/{$branch->id}/menu/{$suffix}";
    }

    public function test_authorized_menu_creation_updates_and_audits(): void
    {
        $branch = Branch::factory()->create();
        $admin = User::factory()->create();
        $admin->forceFill(['is_platform_admin' => true])->save();
        $this->actingAs($admin);
        $category = $this->postJson($this->url($branch, 'categories'), ['name' => 'Pizza', 'slug' => 'pizza'])->assertCreated()->json('data');
        $this->actingAs($this->staff($branch));
        $station = $this->postJson($this->url($branch, 'stations'), ['name' => 'Oven', 'slug' => 'oven'])->assertCreated()->json('data');
        $product = $this->postJson($this->url($branch, 'products'), ['name' => 'Margherita', 'slug' => 'margherita', 'menu_category_id' => $category['id'], 'station_id' => $station['id'], 'price_cents' => 800, 'ingredients' => 'Dough', 'allergens' => 'Milk'])->assertCreated()->json('data');
        $this->patchJson($this->url($branch, 'products/'.$product['id']), ['price_cents' => 1050, 'is_available' => false])->assertOk()->assertJsonPath('data.price_cents', 1050);
        $this->assertDatabaseHas('products', ['id' => $product['id'], 'ingredients' => 'Dough', 'allergens' => 'Milk', 'is_available' => false]);
        $this->assertSame(4, AuditLog::count());
        $this->patchJson($this->url($branch, 'products/'.$product['id']), ['price_cents' => 1050])->assertOk();
        $this->assertSame(4, AuditLog::count());
        $this->getJson($this->url($branch, 'products?search=Margh&category_id='.$category['id']))->assertOk()->assertJsonPath('meta.total', 1);
    }

    public function test_roles_and_nested_resources_are_scoped(): void
    {
        $branch = Branch::factory()->create();
        $other = Branch::factory()->create(['restaurant_id' => $branch->restaurant_id]);
        $category = MenuCategory::factory()->create(['branch_id' => $branch->id]);
        $this->getJson($this->url($branch, 'categories'))->assertUnauthorized();
        foreach (['kitchen', 'pickup'] as $role) {
            $this->actingAs($this->staff($branch, $role))->postJson($this->url($branch, 'categories'), ['name' => 'Xx', 'slug' => 'xx'])->assertNotFound();
        }
        $this->actingAs($this->staff($branch, 'manager', false))->getJson($this->url($branch, 'categories'))->assertNotFound();
        $this->actingAs(User::factory()->create())->getJson($this->url($branch, 'categories'))->assertNotFound();
        $this->actingAs($this->staff($other))->patchJson($this->url($branch, 'categories/'.$category->id), ['name' => 'Tamper'])->assertNotFound();
        $this->patchJson($this->url($other, 'categories/'.$category->id), ['name' => 'Tamper'])->assertNotFound();
        $this->assertSame(0, AuditLog::count());
    }

    public function test_invalid_product_fields_and_ownership_are_rejected_without_audit(): void
    {
        $branch = Branch::factory()->create();
        $other = Branch::factory()->create();
        $category = MenuCategory::factory()->create(['branch_id' => $branch->id]);
        $foreign = MenuCategory::factory()->create(['branch_id' => $other->id]);
        $station = Station::factory()->create(['branch_id' => $branch->id, 'is_active' => false]);
        $this->actingAs($this->staff($branch));
        $base = ['name' => 'Dish', 'slug' => 'dish', 'menu_category_id' => $category->id, 'price_cents' => 800];
        foreach ([['branch_id' => $other->id], ['image_path' => 'secrets.txt'], ['menu_category_id' => $foreign->id], ['station_id' => $station->id], ['price_cents' => -1], ['price_cents' => 2.5]] as $bad) {
            $this->postJson($this->url($branch, 'products'), array_merge($base, $bad))->assertUnprocessable();
        }
        $this->assertSame(0, Product::count());
        $this->assertSame(0, AuditLog::count());
    }

    public function test_customization_assignment_and_choice_availability(): void
    {
        $branch = Branch::factory()->create();
        $category = MenuCategory::factory()->create(['branch_id' => $branch->id]);
        $product = Product::factory()->create(['branch_id' => $branch->id, 'menu_category_id' => $category->id]);
        $this->actingAs($this->staff($branch));
        $group = $this->postJson($this->url($branch, 'option-groups'), ['name' => 'Size', 'slug' => 'size'])->assertCreated()->json('data');
        $row = ['id' => $group['id'], 'min_selections' => 1, 'max_selections' => 1, 'sort_order' => 0];
        $this->putJson($this->url($branch, 'products/'.$product->id.'/groups'), ['groups' => [$row]])->assertUnprocessable();
        $choice = $this->postJson($this->url($branch, 'option-groups/'.$group['id'].'/choices'), ['name' => 'Large', 'slug' => 'large', 'price_delta_cents' => 200])->assertCreated()->json('data');
        $this->putJson($this->url($branch, 'products/'.$product->id.'/groups'), ['groups' => [$row]])->assertOk();
        $this->assertSame(3, AuditLog::count());
        $this->putJson($this->url($branch, 'products/'.$product->id.'/groups'), ['groups' => [$row]])->assertOk();
        $this->assertSame(3, AuditLog::count());
        $this->patchJson($this->url($branch, 'option-groups/'.$group['id'].'/choices/'.$choice['id']), ['is_available' => false])->assertUnprocessable();
        $this->putJson($this->url($branch, 'products/'.$product->id.'/groups'), ['groups' => [$row, $row]])->assertUnprocessable();
        $foreign = OptionGroup::factory()->create();
        $this->putJson($this->url($branch, 'products/'.$product->id.'/groups'), ['groups' => [['id' => $foreign->id, 'min_selections' => 0, 'max_selections' => 1, 'sort_order' => 0]]])->assertUnprocessable();
        $this->assertDatabaseHas('option_choices', ['id' => $choice['id'], 'is_available' => true]);
    }

    public function test_image_upload_replacement_validation_and_removal(): void
    {
        Storage::fake('public');
        $branch = Branch::factory()->create();
        $category = MenuCategory::factory()->create(['branch_id' => $branch->id]);
        $product = Product::factory()->create(['branch_id' => $branch->id, 'menu_category_id' => $category->id]);
        $this->actingAs($this->staff($branch));
        $url = $this->url($branch, 'products/'.$product->id.'/image');
        $this->post($url, ['image' => $this->png()], ['Accept' => 'application/json'])->assertOk();
        $first = $product->fresh()->image_path;
        Storage::disk('public')->assertExists($first);
        $this->post($url, ['image' => $this->png('second.png')], ['Accept' => 'application/json'])->assertOk();
        Storage::disk('public')->assertMissing($first);
        $last = $product->fresh()->image_path;
        $this->post($url, ['image' => UploadedFile::fake()->create('bad.svg', 1, 'image/svg+xml')], ['Accept' => 'application/json'])->assertUnprocessable();
        $this->post($url, ['image' => $this->png('huge.png', 6 * 1024 * 1024)], ['Accept' => 'application/json'])->assertUnprocessable();
        $this->deleteJson($url)->assertOk();
        Storage::disk('public')->assertMissing($last);
        $this->assertNull($product->fresh()->image_path);
        $this->assertSame(3, AuditLog::count());
    }

    public function test_inactive_category_product_can_be_moved_to_active_category(): void
    {
        $branch = Branch::factory()->create();
        $inactive = MenuCategory::factory()->create(['branch_id' => $branch->id, 'is_active' => false]);
        $active = MenuCategory::factory()->create(['branch_id' => $branch->id, 'is_active' => true]);
        $product = Product::factory()->create(['branch_id' => $branch->id, 'menu_category_id' => $inactive->id, 'is_available' => false]);
        $this->actingAs($this->staff($branch));

        $this->patchJson($this->url($branch, 'products/'.$product->id), ['is_available' => true])->assertUnprocessable();
        $this->patchJson($this->url($branch, 'products/'.$product->id), ['menu_category_id' => $active->id, 'is_available' => true])->assertOk();
        $this->assertDatabaseHas('products', ['id' => $product->id, 'menu_category_id' => $active->id, 'is_available' => true]);
        $this->assertSame(1, AuditLog::count());
    }

    public function test_nested_choice_and_image_ids_cannot_cross_branch(): void
    {
        Storage::fake('public');
        $branch = Branch::factory()->create();
        $other = Branch::factory()->create(['restaurant_id' => $branch->restaurant_id]);
        $category = MenuCategory::factory()->create(['branch_id' => $other->id]);
        $product = Product::factory()->create(['branch_id' => $other->id, 'menu_category_id' => $category->id]);
        $group = OptionGroup::factory()->create(['branch_id' => $other->id]);
        $choice = $group->choices()->create(['name' => 'Sauce', 'slug' => 'sauce', 'price_delta_cents' => 0]);
        $this->actingAs($this->staff($branch));

        $this->post($this->url($other, 'products/'.$product->id.'/image'), ['image' => $this->png()], ['Accept' => 'application/json'])->assertNotFound();
        $this->post($this->url($branch, 'products/'.$product->id.'/image'), ['image' => $this->png()], ['Accept' => 'application/json'])->assertNotFound();
        $this->patchJson($this->url($branch, 'option-groups/'.$group->id.'/choices/'.$choice->id), ['name' => 'Changed'])->assertNotFound();
        $this->assertNull($product->fresh()->image_path);
        $this->assertSame('Sauce', $choice->fresh()->name);
        $this->assertSame(0, AuditLog::count());
    }
}
