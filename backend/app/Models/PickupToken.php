<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class PickupToken extends Model
{
    protected $fillable = [
        'order_id',
        'token_hash',
        'token_ciphertext',
        'used_at_utc',
        'used_by',
    ];

    protected $hidden = [
        'token_hash',
        'token_ciphertext',
    ];

    protected function casts(): array
    {
        return [
            'used_at_utc' => 'datetime',
            'used_by' => 'integer',
        ];
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    public function usedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'used_by');
    }

    public function isUsed(): bool
    {
        return $this->used_at_utc !== null;
    }
}
