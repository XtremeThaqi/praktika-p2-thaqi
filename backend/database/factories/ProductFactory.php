<?php

namespace Database\Factories;

use App\Models\MenuCategory;
use App\Models\Product;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<Product> */
class ProductFactory extends Factory
{
    public function definition(): array
    {
        return ['menu_category_id' => MenuCategory::factory(), 'branch_id' => fn (array $attributes) => MenuCategory::findOrFail($attributes['menu_category_id'])->branch_id, 'price_cents' => 800, 'name' => fake()->words(2, true), 'slug' => fake()->unique()->slug(3)];
    }
}
