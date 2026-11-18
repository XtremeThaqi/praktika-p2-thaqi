<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\{HasMany,HasOne};
class Order extends Model { protected $fillable=['branch_id','customer_id','pickup_slot_id','pickup_mode','requested_pickup_at_utc','estimated_ready_at_utc','status','status_version','total_cents']; protected function casts(): array { return ['requested_pickup_at_utc'=>'datetime','estimated_ready_at_utc'=>'datetime','total_cents'=>'integer','status_version'=>'integer']; } public function branch(): BelongsTo{return $this->belongsTo(Branch::class);} public function customer(): BelongsTo{return $this->belongsTo(User::class,'customer_id');} public function pickupSlot(): BelongsTo{return $this->belongsTo(PickupSlot::class);} public function items(): HasMany{return $this->hasMany(OrderItem::class);} public function statusHistory(): HasMany{return $this->hasMany(OrderStatusHistory::class);} public function payment(): HasOne{return $this->hasOne(Payment::class);}}
