<?php

namespace App\Models;

use App\Support\ValidatesMenuAttributes;
use Database\Factories\ProductFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class Product extends Model
{
    /** @use HasFactory<ProductFactory> */
    use HasFactory, ValidatesMenuAttributes;

    protected $fillable = ['branch_id', 'menu_category_id', 'station_id', 'name', 'slug', 'description', 'image_path', 'ingredients', 'allergens', 'price_cents', 'prep_minutes', 'sort_order', 'is_available'];

    protected $attributes = ['sort_order' => 0, 'prep_minutes' => 0, 'is_available' => true];

    protected function casts(): array
    {
        return ['price_cents' => 'integer', 'prep_minutes' => 'integer', 'sort_order' => 'integer', 'is_available' => 'boolean'];
    }

    /** @return BelongsTo<Branch, $this> */
    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    /** @return BelongsTo<MenuCategory, $this> */
    public function menuCategory(): BelongsTo
    {
        return $this->belongsTo(MenuCategory::class);
    }

    /** @return BelongsTo<Station, $this> */
    public function station(): BelongsTo
    {
        return $this->belongsTo(Station::class);
    }

    /** @return BelongsToMany<OptionGroup, $this> */
    public function optionGroups(): BelongsToMany
    {
        return $this->belongsToMany(OptionGroup::class, 'product_option_groups')->using(ProductOptionGroup::class)->withPivot(['id', 'branch_id', 'min_selections', 'max_selections', 'sort_order'])->withTimestamps()->orderByPivot('sort_order')->orderByPivot('id');
    }
}
