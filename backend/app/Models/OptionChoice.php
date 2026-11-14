<?php

namespace App\Models;

use App\Support\ValidatesMenuAttributes;
use Database\Factories\OptionChoiceFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class OptionChoice extends Model
{
    /** @use HasFactory<OptionChoiceFactory> */
    use HasFactory, ValidatesMenuAttributes;

    protected $fillable = ['option_group_id', 'name', 'slug', 'price_delta_cents', 'sort_order', 'is_available'];

    protected $attributes = ['sort_order' => 0, 'price_delta_cents' => 0, 'is_available' => true];

    protected function casts(): array
    {
        return ['price_delta_cents' => 'integer', 'sort_order' => 'integer', 'is_available' => 'boolean'];
    }

    /** @return BelongsTo<OptionGroup, $this> */
    public function optionGroup(): BelongsTo
    {
        return $this->belongsTo(OptionGroup::class);
    }
}
