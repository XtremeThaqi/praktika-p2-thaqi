<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class OrderStatusHistory extends Model { protected $table='order_status_history'; public $timestamps=false; protected $fillable=['order_id','changed_by','version','from_status','to_status','changed_at_utc']; protected function casts(): array{return ['changed_at_utc'=>'datetime'];} }
