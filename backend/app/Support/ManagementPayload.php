<?php

namespace App\Support;

use App\Models\Branch;
use App\Models\OpeningHour;
use App\Models\Restaurant;

class ManagementPayload
{
    public function restaurant(Restaurant $restaurant): array
    {
        $restaurant->loadMissing('businessCategory:id,name,slug', 'approver:id,name');

        return [
            'id' => $restaurant->id,
            'business_category_id' => $restaurant->business_category_id,
            'category' => $restaurant->businessCategory?->only(['id', 'name', 'slug']),
            'name' => $restaurant->name,
            'slug' => $restaurant->slug,
            'description' => $restaurant->description,
            'contact_email' => $restaurant->contact_email,
            'contact_phone' => $restaurant->contact_phone,
            'status' => $restaurant->status,
            'approved_by' => $restaurant->approved_by,
            'approved_at' => $restaurant->approved_at?->toIso8601String(),
            'branches_count' => $restaurant->branches_count ?? $restaurant->branches()->count(),
        ];
    }

    public function branch(Branch $branch): array
    {
        $branch->loadMissing('restaurant:id,name,slug,status');

        return [
            'id' => $branch->id,
            'restaurant_id' => $branch->restaurant_id,
            'restaurant' => $branch->restaurant->only(['id', 'name', 'slug', 'status']),
            'name' => $branch->name,
            'slug' => $branch->slug,
            'address_line_1' => $branch->address_line_1,
            'address_line_2' => $branch->address_line_2,
            'city' => $branch->city,
            'postal_code' => $branch->postal_code,
            'contact_email' => $branch->contact_email,
            'contact_phone' => $branch->contact_phone,
            'latitude' => $branch->latitude,
            'longitude' => $branch->longitude,
            'pickup_instructions' => $branch->pickup_instructions,
            'timezone' => $branch->timezone,
            'default_prep_minutes' => $branch->default_prep_minutes,
            'max_pickup_orders_per_slot' => $branch->max_pickup_orders_per_slot,
            'slot_interval_minutes' => $branch->slot_interval_minutes,
            'advance_booking_days' => $branch->advance_booking_days,
            'pickup_enabled' => $branch->pickup_enabled,
            'status' => $branch->status,
            'accepts_new_pickup_orders' => $branch->acceptsNewPickupOrders(),
        ];
    }

    public function hours(OpeningHour $hour): array
    {
        return [
            'weekday' => $hour->weekday,
            'opens_at' => substr($hour->opens_at, 0, 5),
            'closes_at' => substr($hour->closes_at, 0, 5),
            'closes_next_day' => $hour->closes_next_day,
        ];
    }

    public function settings(Branch $branch): array
    {
        return $branch->only(['pickup_enabled', 'max_pickup_orders_per_slot', 'slot_interval_minutes', 'advance_booking_days', 'default_prep_minutes']);
    }
}
