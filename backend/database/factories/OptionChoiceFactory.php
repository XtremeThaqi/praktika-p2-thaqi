<?php

namespace Database\Factories;

use App\Models\OptionChoice;
use App\Models\OptionGroup;
use Illuminate\Database\Eloquent\Factories\Factory;

/** @extends Factory<OptionChoice> */
class OptionChoiceFactory extends Factory
{
    public function definition(): array
    {
        return ['option_group_id' => OptionGroup::factory(), 'name' => fake()->words(2, true), 'slug' => fake()->unique()->slug(3)];
    }
}
