<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class OrderItem extends Model
{
    public const PREPARATION_PENDING = 'pending';

    public const PREPARATION_IN_PROGRESS = 'in_progress';

    public const PREPARATION_COMPLETED = 'completed';

    protected $fillable = [
        'order_id',
        'product_id',
        'station_id',
        'station_name_snapshot',
        'product_name_snapshot',
        'quantity',
        'unit_price_cents',
        'line_total_cents',
        'note',
        'preparation_status',
        'preparation_started_at_utc',
        'preparation_completed_at_utc',
        'completed_by',
    ];

    protected function casts(): array
    {
        return [
            'quantity' => 'integer',
            'unit_price_cents' => 'integer',
            'line_total_cents' => 'integer',
            'station_id' => 'integer',
            'completed_by' => 'integer',
            'preparation_started_at_utc' => 'datetime',
            'preparation_completed_at_utc' => 'datetime',
        ];
    }

    public function order(): BelongsTo
    {
        return $this->belongsTo(Order::class);
    }

    public function options(): HasMany
    {
        return $this->hasMany(OrderItemOption::class);
    }

    public function station(): BelongsTo
    {
        return $this->belongsTo(Station::class);
    }

    public function completedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'completed_by');
    }

    public function preparationEvents(): HasMany
    {
        return $this->hasMany(OrderItemPreparationEvent::class)->orderBy('changed_at_utc')->orderBy('id');
    }
}
