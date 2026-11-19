<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ReadyTimeHistory extends Model
{
    protected $table = 'ready_time_history';

    public $timestamps = false;

    protected $fillable = [
        'order_id',
        'changed_by',
        'previous_ready_at_utc',
        'new_ready_at_utc',
        'reason',
        'changed_at_utc',
    ];

    protected function casts(): array
    {
        return [
            'previous_ready_at_utc' => 'datetime',
            'new_ready_at_utc' => 'datetime',
            'changed_at_utc' => 'datetime',
        ];
    }

    public function changedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'changed_by');
    }
}
