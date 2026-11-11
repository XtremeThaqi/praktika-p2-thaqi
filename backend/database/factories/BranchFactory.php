<?php

namespace Database\Factories;

use App\Models\Branch;
use App\Models\Restaurant;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<Branch> */
class BranchFactory extends Factory
{
    public function definition(): array
    {
        return [
            'restaurant_id' => Restaurant::factory(),
            'name' => fake()->streetName(),
            'slug' => fake()->unique()->slug(2),
            'address_line_1' => fake()->streetAddress(),
            'city' => 'Lipjan',
        ];
    }
}
