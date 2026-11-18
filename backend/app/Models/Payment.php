<?php
namespace App\Models;
use Illuminate\Database\Eloquent\Model;
class Payment extends Model { protected $fillable=['order_id','status','amount_cents']; protected function casts(): array{return ['amount_cents'=>'integer'];} }
