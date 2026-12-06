<?php

namespace App\Models;

use Database\Factories\BranchFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Branch extends Model
{
    /** @use HasFactory<BranchFactory> */
    use HasFactory;

    protected $attributes = [
        'status' => self::STATUS_ACTIVE,
        // A valid IANA name; Kosovo uses Europe/Belgrade ("Europe/Pristina" does not exist).
        'timezone' => 'Europe/Belgrade',
        'default_prep_minutes' => 20,
        'max_pickup_orders_per_slot' => 8,
        'slot_interval_minutes' => 15,
        'advance_booking_days' => 7,
        'pickup_enabled' => true,
    ];

    public const STATUS_ACTIVE = 'active';

    public const STATUS_SUSPENDED = 'suspended';

    protected $fillable = [
        'restaurant_id',
        'name',
        'slug',
        'address_line_1',
        'address_line_2',
        'city',
        'postal_code',
        'contact_email',
        'contact_phone',
        'latitude',
        'longitude',
        'pickup_instructions',
        'timezone',
        'default_prep_minutes',
        'max_pickup_orders_per_slot',
        'slot_interval_minutes',
        'advance_booking_days',
        'pickup_enabled',
    ];

    protected function casts(): array
    {
        return [
            'latitude' => 'decimal:7',
            'longitude' => 'decimal:7',
            'pickup_enabled' => 'boolean',
            'default_prep_minutes' => 'integer',
            'max_pickup_orders_per_slot' => 'integer',
            'slot_interval_minutes' => 'integer',
            'advance_booking_days' => 'integer',
        ];
    }

    /** @return HasMany<MenuCategory, $this> */
    public function menuCategories(): HasMany
    {
        return $this->hasMany(MenuCategory::class)->orderBy('sort_order')->orderBy('id');
    }

    /** @return HasMany<Product, $this> */
    public function products(): HasMany
    {
        return $this->hasMany(Product::class)->orderBy('sort_order')->orderBy('id');
    }

    /** @return HasMany<OptionGroup, $this> */
    public function optionGroups(): HasMany
    {
        return $this->hasMany(OptionGroup::class)->orderBy('sort_order')->orderBy('id');
    }

    /** @return HasMany<Station, $this> */
    public function stations(): HasMany
    {
        return $this->hasMany(Station::class)->orderBy('sort_order')->orderBy('id');
    }

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function staffMemberships(): HasMany
    {
        return $this->hasMany(StaffMembership::class);
    }

    public function openingHours(): HasMany
    {
        return $this->hasMany(OpeningHour::class);
    }

    // The later slot allocator must also check hours and remaining slot capacity.
    public function acceptsNewPickupOrders(): bool
    {
        return $this->status === self::STATUS_ACTIVE
            && $this->pickup_enabled
            && $this->restaurant->status === Restaurant::STATUS_APPROVED;
    }

    public function staffMembers(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'staff_memberships')
            ->withPivot(['role', 'is_active'])
            ->withTimestamps();
    }
}
