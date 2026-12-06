<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PickupSlot extends Model
{
    protected $fillable = ['branch_id', 'starts_at_utc', 'ends_at_utc', 'capacity', 'reserved_count'];

    protected function casts(): array
    {
        return ['starts_at_utc' => 'datetime', 'ends_at_utc' => 'datetime', 'capacity' => 'integer', 'reserved_count' => 'integer'];
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }
}
