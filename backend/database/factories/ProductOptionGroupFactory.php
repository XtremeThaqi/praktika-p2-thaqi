<?php

namespace Database\Factories;

use App\Models\OptionGroup;
use App\Models\Product;
use App\Models\ProductOptionGroup;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<ProductOptionGroup> */
class ProductOptionGroupFactory extends Factory
{
    public function definition(): array
    {
        return ['product_id' => Product::factory(), 'branch_id' => fn (array $attributes) => Product::findOrFail($attributes['product_id'])->branch_id, 'option_group_id' => fn (array $attributes) => OptionGroup::factory()->create(['branch_id' => $attributes['branch_id']])->id];
    }
}
