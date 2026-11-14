<?php

namespace App\Models;

use App\Support\ValidatesMenuAttributes;
use Database\Factories\OptionGroupFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

class OptionGroup extends Model
{
    /** @use HasFactory<OptionGroupFactory> */
    use HasFactory, ValidatesMenuAttributes;

    protected $fillable = ['branch_id', 'name', 'slug', 'description', 'sort_order', 'is_active'];

    protected $attributes = ['sort_order' => 0, 'is_active' => true];

    protected function casts(): array
    {
        return ['sort_order' => 'integer', 'is_active' => 'boolean'];
    }

    /** @return BelongsTo<Branch, $this> */
    public function branch(): BelongsTo
    {
        return $this->belongsTo(Branch::class);
    }

    /** @return HasMany<OptionChoice, $this> */
    public function choices(): HasMany
    {
        return $this->hasMany(OptionChoice::class)->orderBy('sort_order')->orderBy('id');
    }

    /** @return BelongsToMany<Product, $this> */
    public function products(): BelongsToMany
    {
        return $this->belongsToMany(Product::class, 'product_option_groups')->using(ProductOptionGroup::class)->withPivot(['id', 'branch_id', 'min_selections', 'max_selections', 'sort_order'])->withTimestamps()->orderByPivot('sort_order')->orderByPivot('id');
    }
}
