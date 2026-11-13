<?php

namespace App\Support;

use App\Models\Branch;
use App\Models\Restaurant;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class ManagementInput
{
    private const PHONE = 'regex:/^\+?[0-9][0-9 ()-]{5,31}$/';

    private const SLUG = 'regex:/^[a-z0-9]+(?:-[a-z0-9]+)*$/';

    public function restaurant(Request $request, ?Restaurant $restaurant = null): array
    {
        $this->only($request, ['business_category_id', 'name', 'slug', 'description', 'contact_email', 'contact_phone']);
        $required = $restaurant ? 'sometimes' : 'required';

        return $request->validate([
            'business_category_id' => [$required, 'integer', Rule::exists('business_categories', 'id')->where('is_active', true)],
            'name' => [$required, 'string', 'min:2', 'max:160'],
            'slug' => [$required, 'string', 'max:160', self::SLUG, Rule::unique('restaurants', 'slug')->ignore($restaurant?->id)],
            'description' => ['sometimes', 'nullable', 'string', 'max:4000'],
            'contact_email' => ['sometimes', 'nullable', 'email:rfc', 'max:254'],
            'contact_phone' => ['sometimes', 'nullable', 'string', 'max:32', self::PHONE],
        ]);
    }

    public function branch(Request $request, int $restaurantId, ?Branch $branch = null): array
    {
        $fields = ['name', 'slug', 'address_line_1', 'address_line_2', 'city', 'postal_code', 'contact_email', 'contact_phone', 'latitude', 'longitude', 'pickup_instructions', 'timezone'];
        $this->only($request, $fields);
        $required = $branch ? 'sometimes' : 'required';
        $data = $request->validate([
            'name' => [$required, 'string', 'min:2', 'max:160'],
            'slug' => [$required, 'string', 'max:160', self::SLUG, Rule::unique('branches', 'slug')->where('restaurant_id', $restaurantId)->ignore($branch?->id)],
            'address_line_1' => [$required, 'string', 'min:3', 'max:255'],
            'address_line_2' => ['sometimes', 'nullable', 'string', 'max:255'],
            'city' => [$required, 'string', 'min:2', 'max:120'],
            'postal_code' => ['sometimes', 'nullable', 'string', 'max:20'],
            'contact_email' => ['sometimes', 'nullable', 'email:rfc', 'max:254'],
            'contact_phone' => ['sometimes', 'nullable', 'string', 'max:32', self::PHONE],
            'latitude' => ['sometimes', 'nullable', 'numeric', 'between:-90,90'],
            'longitude' => ['sometimes', 'nullable', 'numeric', 'between:-180,180'],
            'pickup_instructions' => ['sometimes', 'nullable', 'string', 'max:2000'],
            'timezone' => ['sometimes', 'timezone', 'max:64'],
        ]);

        $latitude = array_key_exists('latitude', $data) ? $data['latitude'] : $branch?->latitude;
        $longitude = array_key_exists('longitude', $data) ? $data['longitude'] : $branch?->longitude;
        if (($latitude === null) !== ($longitude === null)) {
            throw ValidationException::withMessages(['coordinates' => 'Latitude and longitude must both be provided or both be null.']);
        }

        return $data;
    }

    public function pickupSettings(Request $request): array
    {
        $this->only($request, ['pickup_enabled', 'max_pickup_orders_per_slot', 'slot_interval_minutes', 'advance_booking_days', 'default_prep_minutes']);

        return $request->validate([
            'pickup_enabled' => ['required', 'boolean'],
            'max_pickup_orders_per_slot' => ['required', 'integer', 'between:1,100'],
            'slot_interval_minutes' => ['required', 'integer', Rule::in([5, 10, 15, 20, 30, 60])],
            'advance_booking_days' => ['required', 'integer', 'between:1,30'],
            'default_prep_minutes' => ['required', 'integer', 'between:1,240'],
        ]);
    }

    public function only(Request $request, array $allowed): void
    {
        if (array_diff(array_keys($request->all()), $allowed) !== []) {
            throw ValidationException::withMessages(['request' => 'Unexpected fields are not allowed.']);
        }
    }
}
