<?php

namespace Database\Factories;

use App\Models\BusinessCategory;
use App\Models\Restaurant;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<Restaurant> */
class RestaurantFactory extends Factory
{
    public function definition(): array
    {
        return [
            'business_category_id' => BusinessCategory::factory(),
            'name' => fake()->company(),
            'slug' => fake()->unique()->slug(3),
            'description' => fake()->sentence(),
        ];
    }
}
