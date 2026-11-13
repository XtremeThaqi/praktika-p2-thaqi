<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('branches', function (Blueprint $table) {
            $table->unsignedSmallInteger('max_pickup_orders_per_slot')->default(8);
            $table->unsignedSmallInteger('slot_interval_minutes')->default(15);
            $table->unsignedTinyInteger('advance_booking_days')->default(7);
            $table->boolean('pickup_enabled')->default(true);
        });
    }

    public function down(): void
    {
        Schema::table('branches', function (Blueprint $table) {
            $table->dropColumn(['max_pickup_orders_per_slot', 'slot_interval_minutes', 'advance_booking_days', 'pickup_enabled']);
        });
    }
};
