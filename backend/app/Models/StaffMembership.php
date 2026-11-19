<?php

namespace App\Models;

use Database\Factories\StaffMembershipFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class StaffMembership extends Model
{
    /** @use HasFactory<StaffMembershipFactory> */
    use HasFactory;

    protected $attributes = ['is_active' => true];

    public const ROLE_MANAGER = 'manager';

    public const ROLE_KITCHEN = 'kitchen';

    public const ROLE_PICKUP = 'pickup';

    protected $fillable = ['user_id', 'branch_id', 'station_id', 'role', 'is_active'];

    protected function casts(): array
    {
        return ['station_id' => 'integer', 'is_active' => 'boolean'];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function station(): BelongsTo
    {
        return $this->belongsTo(Station::class);
    }
}
