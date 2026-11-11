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
        'timezone' => 'Europe/Pristina',
        'default_prep_minutes' => 20,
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
    ];

    public function restaurant(): BelongsTo
    {
        return $this->belongsTo(Restaurant::class);
    }

    public function staffMemberships(): HasMany
    {
        return $this->hasMany(StaffMembership::class);
    }

    public function staffMembers(): BelongsToMany
    {
        return $this->belongsToMany(User::class, 'staff_memberships')
            ->withPivot(['role', 'is_active'])
            ->withTimestamps();
    }
}
