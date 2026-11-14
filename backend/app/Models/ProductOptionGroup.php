<?php

namespace App\Models;

use App\Support\ValidatesMenuAttributes;
use Database\Factories\ProductOptionGroupFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\Pivot;

class ProductOptionGroup extends Pivot
{
    /** @use HasFactory<ProductOptionGroupFactory> */
    use HasFactory, ValidatesMenuAttributes;

    protected $table = 'product_option_groups';

    public $incrementing = true;

    protected $fillable = ['branch_id', 'product_id', 'option_group_id', 'min_selections', 'max_selections', 'sort_order'];

    protected $attributes = ['min_selections' => 0, 'max_selections' => 1, 'sort_order' => 0];

    protected function casts(): array
    {
        return ['branch_id' => 'integer', 'min_selections' => 'integer', 'max_selections' => 'integer', 'sort_order' => 'integer'];
    }

    /** @return BelongsTo<Product, $this> */
    public function product(): BelongsTo
    {
        return $this->belongsTo(Product::class);
    }

    /** @return BelongsTo<OptionGroup, $this> */
    public function optionGroup(): BelongsTo
    {
        return $this->belongsTo(OptionGroup::class);
    }

    /** @return BelongsTo<Branch, $this> */
    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }
}
