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
use Illuminate\Testing\TestResponse;
use Tests\TestCase;

class CartQuoteTest extends TestCase
{
    use RefreshDatabase;

    private function branch(): Branch
    {
        $restaurant = Restaurant::factory()->create();
        $restaurant->forceFill(['status' => Restaurant::STATUS_APPROVED, 'approved_at' => now()])->save();

        return Branch::factory()->create(['restaurant_id' => $restaurant->id]);
    }

    private function product(Branch $branch, int $cents = 800): Product
    {
        $category = MenuCategory::factory()->create(['branch_id' => $branch->id]);

        return Product::factory()->create(['branch_id' => $branch->id, 'menu_category_id' => $category->id, 'price_cents' => $cents]);
    }

    private function line(Product $product, array $choices = [], int $quantity = 1, string $id = 'line-1'): array
    {
        return ['id' => $id, 'product_id' => $product->id, 'choice_ids' => $choices, 'quantity' => $quantity];
    }

    private function quote(Branch $branch, array $lines): TestResponse
    {
        return $this->postJson("/api/public/branches/{$branch->id}/cart/quote", ['lines' => $lines]);
    }

    public function test_guest_quote_uses_persisted_prices_modifiers_quantities_and_multiple_lines(): void
    {
        $branch = $this->branch();
        $pizza = $this->product($branch);
        $drink = $this->product($branch, 250);
        $group = OptionGroup::factory()->create(['branch_id' => $branch->id]);
        $large = OptionChoice::factory()->create(['option_group_id' => $group->id, 'price_delta_cents' => 200]);
        $cheese = OptionChoice::factory()->create(['option_group_id' => $group->id, 'price_delta_cents' => 150]);
        $discount = OptionChoice::factory()->create(['option_group_id' => $group->id, 'price_delta_cents' => -50]);
        ProductOptionGroup::create(['branch_id' => $branch->id, 'product_id' => $pizza->id, 'option_group_id' => $group->id, 'min_selections' => 0, 'max_selections' => 3, 'sort_order' => 0]);

        $this->quote($branch, [$this->line($pizza, [$large->id, $cheese->id, $discount->id], 2), $this->line($drink, [], 1, 'line-2')])
            ->assertOk()->assertJsonPath('data.valid', true)
            ->assertJsonPath('data.lines.0.unit_price_cents', 1100)
            ->assertJsonPath('data.lines.0.line_total_cents', 2200)
            ->assertJsonPath('data.lines.1.line_total_cents', 250)
            ->assertJsonPath('data.subtotal_cents', 2450);
        $this->quote($branch, [$this->line($pizza)])->assertOk()->assertJsonPath('data.subtotal_cents', 800);
        $this->postJson("/api/public/branches/{$branch->id}/cart/quote", ['lines' => [$this->line($pizza) + ['unit_price_cents' => 1]]])->assertUnprocessable();
        $this->assertDatabaseCount('products', 2);
    }

    public function test_invalid_selection_is_identified_per_line_without_a_partial_authoritative_subtotal(): void
    {
        $branch = $this->branch();
        $pizza = $this->product($branch);
        $group = OptionGroup::factory()->create(['branch_id' => $branch->id, 'name' => 'Size']);
        $small = OptionChoice::factory()->create(['option_group_id' => $group->id]);
        ProductOptionGroup::create(['branch_id' => $branch->id, 'product_id' => $pizza->id, 'option_group_id' => $group->id, 'min_selections' => 1, 'max_selections' => 1, 'sort_order' => 0]);

        $this->quote($branch, [$this->line($pizza)])->assertOk()->assertJsonPath('data.valid', false)->assertJsonPath('data.subtotal_cents', null)->assertJsonPath('data.lines.0.valid', false);
        $this->quote($branch, [$this->line($pizza, [$small->id])])->assertOk()->assertJsonPath('data.valid', true);
        $this->quote($branch, [$this->line($pizza, [$small->id, $small->id])])->assertUnprocessable();
        $small->forceFill(['is_available' => false])->save();
        $this->quote($branch, [$this->line($pizza, [$small->id])])->assertOk()->assertJsonPath('data.valid', false);
        $group->forceFill(['is_active' => false])->save();
        $this->quote($branch, [$this->line($pizza)])->assertOk()->assertJsonPath('data.valid', false);
    }

    public function test_cross_branch_unknown_and_unavailable_products_are_not_quoted(): void
    {
        $branch = $this->branch();
        $other = $this->branch();
        $own = $this->product($branch);
        $foreign = $this->product($other);
        $response = $this->quote($branch, [$this->line($own), $this->line($foreign, [], 1, 'line-2')])->assertOk()->assertJsonPath('data.valid', false);
        $this->assertNull($response->json('data.subtotal_cents'));
        $this->assertNull($response->json('data.lines.1.name'));
        $this->quote($branch, [['id' => 'missing', 'product_id' => 999999, 'choice_ids' => [], 'quantity' => 1]])->assertOk()->assertJsonPath('data.lines.0.valid', false);
        $own->forceFill(['is_available' => false])->save();
        $this->quote($branch, [$this->line($own)])->assertOk()->assertJsonPath('data.lines.0.valid', false)->assertJsonPath('data.lines.0.name', null);
        $own->forceFill(['is_available' => true])->save();
        $own->menuCategory->forceFill(['is_active' => false])->save();
        $this->quote($branch, [$this->line($own)])->assertOk()->assertJsonPath('data.lines.0.valid', false);
    }

    public function test_branch_lifecycle_and_pickup_setting_control_quotes(): void
    {
        $branch = $this->branch();
        $product = $this->product($branch);
        $branch->forceFill(['pickup_enabled' => false])->save();
        $this->quote($branch, [$this->line($product)])->assertStatus(409);
        $branch->forceFill(['pickup_enabled' => true, 'status' => Branch::STATUS_SUSPENDED])->save();
        $this->quote($branch, [$this->line($product)])->assertNotFound();
        $branch->forceFill(['status' => Branch::STATUS_ACTIVE])->save();
        $branch->restaurant->forceFill(['status' => Restaurant::STATUS_SUSPENDED])->save();
        $this->quote($branch, [$this->line($product)])->assertNotFound();
    }

    public function test_dishes_sharing_an_option_group_can_take_the_same_choice_on_separate_lines(): void
    {
        $branch = $this->branch();
        $margherita = $this->product($branch, 700);
        $pepperoni = $this->product($branch, 850);
        $size = OptionGroup::factory()->create(['branch_id' => $branch->id]);
        $large = OptionChoice::factory()->create(['option_group_id' => $size->id, 'price_delta_cents' => 200]);
        foreach ([$margherita, $pepperoni] as $product) {
            ProductOptionGroup::create(['branch_id' => $branch->id, 'product_id' => $product->id, 'option_group_id' => $size->id, 'min_selections' => 1, 'max_selections' => 1, 'sort_order' => 0]);
        }

        $this->quote($branch, [$this->line($margherita, [$large->id]), $this->line($pepperoni, [$large->id], 1, 'line-2')])
            ->assertOk()->assertJsonPath('data.valid', true)
            ->assertJsonPath('data.subtotal_cents', 1950);
        // The same choice twice within one line is still refused.
        $this->quote($branch, [$this->line($margherita, [$large->id, $large->id])])
            ->assertUnprocessable()->assertJsonValidationErrors(['lines.0.choice_ids']);
    }

    public function test_quote_payload_is_strict_bounded_and_read_only(): void
    {
        $branch = $this->branch();
        $product = $this->product($branch);
        $url = "/api/public/branches/{$branch->id}/cart/quote";
        foreach ([0, -1, 1.5, 21] as $quantity) {
            $line = $this->line($product);
            $line['quantity'] = $quantity;
            $this->assertSame(422, $this->quote($branch, [$line])->status(), "Quantity {$quantity} must be rejected.");
        }
        $this->quote($branch, array_fill(0, 21, $this->line($product)))->assertUnprocessable();
        $this->postJson($url, ['lines' => [$this->line($product)], 'price_cents' => 1])->assertUnprocessable();
        $this->postJson($url, ['lines' => [$this->line($product) + ['branch_id' => 999]]])->assertUnprocessable();
        $this->postJson($url, ['lines' => [$this->line($product) + ['note' => str_repeat('a', 501)]]])->assertUnprocessable();
        $this->postJson($url, ['lines' => [$this->line($product) + ['note' => str_repeat('a', 17_000)]]])->assertStatus(413);
        $this->quote($branch, [$this->line($product), $this->line($product)])->assertUnprocessable();
        $this->assertDatabaseCount('products', 1);
        $this->assertDatabaseCount('audit_logs', 0);
        $this->assertDatabaseMissing('migrations', ['migration' => 'create_orders_table']);
    }

    public function test_current_price_is_returned_after_a_menu_change(): void
    {
        $branch = $this->branch();
        $product = $this->product($branch, 800);
        $this->quote($branch, [$this->line($product)])->assertJsonPath('data.lines.0.unit_price_cents', 800);
        $product->forceFill(['price_cents' => 950])->save();
        $this->quote($branch, [$this->line($product)])->assertJsonPath('data.lines.0.unit_price_cents', 950);
    }
}
