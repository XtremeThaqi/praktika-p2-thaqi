<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('orders', function (Blueprint $table) {
            $table->index(['branch_id', 'created_at'], 'orders_branch_created_index');
        });

        Schema::table('order_status_history', function (Blueprint $table) {
            $table->index(['order_id', 'to_status', 'changed_at_utc'], 'order_status_history_ready_lookup_index');
        });
    }

    public function down(): void
    {
        Schema::table('order_status_history', function (Blueprint $table) {
            $table->dropIndex('order_status_history_ready_lookup_index');
        });

        Schema::table('orders', function (Blueprint $table) {
            $table->dropIndex('orders_branch_created_index');
        });
    }
};
