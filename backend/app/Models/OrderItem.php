<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;
class OrderItem extends Model { protected $fillable=['order_id','product_id','product_name_snapshot','quantity','unit_price_cents','line_total_cents','note']; protected function casts(): array{return ['quantity'=>'integer','unit_price_cents'=>'integer','line_total_cents'=>'integer'];} public function options(): HasMany{return $this->hasMany(OrderItemOption::class);}}
