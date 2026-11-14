<?php

namespace Database\Factories;

use App\Models\Branch;
use App\Models\MenuCategory;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<MenuCategory> */
class MenuCategoryFactory extends Factory
{
    public function definition(): array
    {
        return ['branch_id' => Branch::factory(), 'name' => fake()->words(2, true), 'slug' => fake()->unique()->slug(3)];
    }
}
