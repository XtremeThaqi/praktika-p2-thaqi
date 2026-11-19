<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class OrderItemPreparationEvent extends Model
{
    public $timestamps = false;

    protected $fillable = [
        'order_item_id',
        'station_id',
        'changed_by',
        'from_status',
        'to_status',
        'changed_at_utc',
    ];

    protected function casts(): array
    {
        return ['changed_at_utc' => 'datetime'];
    }

    public function item(): BelongsTo
    {
        return $this->belongsTo(OrderItem::class, 'order_item_id');
    }

    public function station(): BelongsTo
    {
        return $this->belongsTo(Station::class);
    }

    public function changedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'changed_by');
    }
}
