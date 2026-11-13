<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class OpeningHour extends Model
{
    protected $fillable = ['branch_id', 'weekday', 'opens_at', 'closes_at', 'closes_next_day'];

    protected function casts(): array
    {
        return ['weekday' => 'integer', 'closes_next_day' => 'boolean'];
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }
}
