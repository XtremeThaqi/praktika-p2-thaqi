<?php

namespace App\Support;

use Illuminate\Support\Facades\Validator;
use Illuminate\Validation\ValidationException;

trait ValidatesMenuAttributes
{
    public static function bootValidatesMenuAttributes(): void
    {
        static::saving(function ($model) {
            $data = $model->getAttributes();
            $rules = [];
            foreach (['price_cents' => [0, 1000000], 'price_delta_cents' => [-1000000, 1000000], 'prep_minutes' => [0, 240], 'sort_order' => [0, 65535], 'min_selections' => [0, 20], 'max_selections' => [0, 20]] as $field => [$min, $max]) {
                if (array_key_exists($field, $data)) {
                    if (! is_int($data[$field]) && (! is_string($data[$field]) || ! preg_match('/^-?\d+$/D', $data[$field]))) {
                        throw ValidationException::withMessages([$field => 'Use a whole integer.']);
                    }
                    $rules[$field] = ['required', 'integer', "between:$min,$max"];
                }
            }
            if ($model->getTable() === 'products') {
                $rules['price_cents'] = ['required', 'integer', 'between:0,1000000'];
            }
            if (array_key_exists('max_selections', $data)) {
                $rules['max_selections'][] = 'gte:min_selections';
            }
            foreach (['is_active', 'is_available'] as $field) {
                if (array_key_exists($field, $data)) {
                    $rules[$field] = ['required', 'boolean'];
                }
            }
            if ($model->getTable() !== 'product_option_groups') {
                $rules['name'] = ['required', 'string', 'max:160'];
                $rules['slug'] = ['required', 'string', 'max:160', 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/D'];
            }
            Validator::make($data, $rules)->validate();
        });
    }
}
