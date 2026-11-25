<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class Order extends Model
{
    public const STATUS_PENDING = 'pending';

    public const STATUS_ACCEPTED = 'accepted';

    public const STATUS_PREPARING = 'preparing';

    public const STATUS_READY = 'ready';

    public const STATUS_COMPLETED = 'completed';

    public const STATUS_REJECTED = 'rejected';

    public const STATUS_CANCELLED = 'cancelled';

    public const ACTIVE_STATUSES = [
        self::STATUS_ACCEPTED,
        self::STATUS_PREPARING,
        self::STATUS_READY,
    ];

    public const ALL_STATUSES = [
        self::STATUS_PENDING,
        self::STATUS_ACCEPTED,
        self::STATUS_PREPARING,
        self::STATUS_READY,
        self::STATUS_COMPLETED,
        self::STATUS_REJECTED,
        self::STATUS_CANCELLED,
    ];

    protected $fillable = [
        'branch_id',
        'customer_id',
        'pickup_slot_id',
        'pickup_mode',
        'requested_pickup_at_utc',
        'estimated_ready_at_utc',
        'preparation_started_at_utc',
        'packaging_confirmed_at_utc',
        'packaging_confirmed_by',
        'capacity_released_at_utc',
        'completed_at_utc',
        'completed_by',
        'status',
        'status_version',
        'total_cents',
    ];

    protected function casts(): array
    {
        return [
            'requested_pickup_at_utc' => 'datetime',
            'estimated_ready_at_utc' => 'datetime',
            'preparation_started_at_utc' => 'datetime',
            'packaging_confirmed_at_utc' => 'datetime',
            'capacity_released_at_utc' => 'datetime',
            'completed_at_utc' => 'datetime',
            'completed_by' => 'integer',
            'total_cents' => 'integer',
            'status_version' => 'integer',
        ];
    }

    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    public function customer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'customer_id');
    }

    public function pickupSlot(): BelongsTo
    {
        return $this->belongsTo(PickupSlot::class);
    }

    public function items(): HasMany
    {
        return $this->hasMany(OrderItem::class)->orderBy('id');
    }

    public function statusHistory(): HasMany
    {
        return $this->hasMany(OrderStatusHistory::class)->orderBy('version');
    }

    public function payment(): HasOne
    {
        return $this->hasOne(Payment::class);
    }

    public function pickupToken(): HasOne
    {
        return $this->hasOne(PickupToken::class);
    }

    public function readyTimeHistory(): HasMany
    {
        return $this->hasMany(ReadyTimeHistory::class)->orderBy('changed_at_utc')->orderBy('id');
    }

    public function packagingConfirmedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'packaging_confirmed_by');
    }

    public function completedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'completed_by');
    }

    public function isActive(): bool
    {
        return in_array($this->status, self::ACTIVE_STATUSES, true);
    }

    public function isTerminal(): bool
    {
        return in_array($this->status, [self::STATUS_COMPLETED, self::STATUS_REJECTED, self::STATUS_CANCELLED], true);
    }
}
