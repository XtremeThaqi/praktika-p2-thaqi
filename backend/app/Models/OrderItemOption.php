<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

class OrderItemOption extends Model
{
    public $timestamps = false;

    protected $fillable = ['order_item_id', 'option_choice_id', 'group_name_snapshot', 'choice_name_snapshot', 'price_delta_cents_snapshot'];

    protected function casts(): array
    {
        return ['price_delta_cents_snapshot' => 'integer'];
    }
}
