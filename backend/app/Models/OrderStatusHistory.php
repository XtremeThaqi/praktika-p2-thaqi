<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class OrderStatusHistory extends Model
{
    protected $table = 'order_status_history';

    public $timestamps = false;

    protected $fillable = [
        'order_id',
        'changed_by',
        'version',
        'from_status',
        'to_status',
        'reason',
        'changed_at_utc',
    ];

    protected function casts(): array
    {
        return [
            'version' => 'integer',
            'changed_at_utc' => 'datetime',
        ];
    }

    public function changedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'changed_by');
    }
}
