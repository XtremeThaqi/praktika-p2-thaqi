<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('staff_memberships', function (Blueprint $table) {
            $table->foreignId('station_id')->nullable()->after('branch_id')->constrained('stations')->restrictOnDelete();
            $table->index(['branch_id', 'station_id'], 'staff_memberships_branch_station_index');
        });

        Schema::table('orders', function (Blueprint $table) {
            $table->dateTime('preparation_started_at_utc')->nullable()->after('estimated_ready_at_utc');
            $table->dateTime('packaging_confirmed_at_utc')->nullable();
            $table->foreignId('packaging_confirmed_by')->nullable()->after('packaging_confirmed_at_utc')->constrained('users')->restrictOnDelete();
            $table->dateTime('capacity_released_at_utc')->nullable();
            $table->index(['branch_id', 'status', 'estimated_ready_at_utc'], 'orders_branch_status_ready_index');
        });

        Schema::table('order_items', function (Blueprint $table) {
            $table->foreignId('station_id')->nullable()->after('product_id')->constrained('stations')->restrictOnDelete();
            $table->string('station_name_snapshot', 160)->nullable()->after('station_id');
            $table->string('preparation_status', 20)->default('pending')->after('note');
            $table->dateTime('preparation_started_at_utc')->nullable();
            $table->dateTime('preparation_completed_at_utc')->nullable();
            $table->foreignId('completed_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->index(['order_id', 'station_id', 'preparation_status'], 'order_items_preparation_index');
        });

        Schema::table('order_status_history', function (Blueprint $table) {
            $table->string('reason', 500)->nullable()->after('to_status');
        });

        Schema::create('order_item_preparation_events', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_item_id')->constrained()->restrictOnDelete();
            $table->foreignId('station_id')->nullable()->constrained()->restrictOnDelete();
            $table->foreignId('changed_by')->constrained('users')->restrictOnDelete();
            $table->string('from_status', 20)->nullable();
            $table->string('to_status', 20);
            $table->dateTime('changed_at_utc');
            $table->index(['order_item_id', 'changed_at_utc']);
        });

        Schema::create('ready_time_history', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->constrained()->restrictOnDelete();
            $table->foreignId('changed_by')->constrained('users')->restrictOnDelete();
            $table->dateTime('previous_ready_at_utc')->nullable();
            $table->dateTime('new_ready_at_utc');
            $table->string('reason', 500);
            $table->dateTime('changed_at_utc');
            $table->index(['order_id', 'changed_at_utc']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('ready_time_history');
        Schema::dropIfExists('order_item_preparation_events');
        Schema::table('order_status_history', function (Blueprint $table) {
            $table->dropColumn('reason');
        });
        Schema::table('order_items', function (Blueprint $table) {
            $table->dropIndex('order_items_preparation_index');
            $table->dropConstrainedForeignId('station_id');
            $table->dropColumn(['station_name_snapshot', 'preparation_status', 'preparation_started_at_utc', 'preparation_completed_at_utc']);
            $table->dropConstrainedForeignId('completed_by');
        });
        Schema::table('orders', function (Blueprint $table) {
            $table->dropIndex('orders_branch_status_ready_index');
            $table->dropConstrainedForeignId('packaging_confirmed_by');
            $table->dropColumn(['preparation_started_at_utc', 'packaging_confirmed_at_utc', 'capacity_released_at_utc']);
        });
        Schema::table('staff_memberships', function (Blueprint $table) {
            $table->dropIndex('staff_memberships_branch_station_index');
            $table->dropConstrainedForeignId('station_id');
        });
    }
};
