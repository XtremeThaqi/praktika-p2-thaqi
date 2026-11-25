<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pickup_tokens', function (Blueprint $table) {
            $table->id();
            $table->foreignId('order_id')->unique()->constrained()->restrictOnDelete();
            $table->char('token_hash', 64)->unique();
            $table->text('token_ciphertext');
            $table->dateTime('used_at_utc')->nullable();
            $table->foreignId('used_by')->nullable()->constrained('users')->restrictOnDelete();
            $table->timestamps();
            $table->index('used_at_utc');
        });

        Schema::table('orders', function (Blueprint $table) {
            $table->dateTime('completed_at_utc')->nullable()->after('capacity_released_at_utc');
            $table->foreignId('completed_by')->nullable()->after('completed_at_utc')->constrained('users')->restrictOnDelete();
            $table->index(['branch_id', 'status', 'completed_at_utc'], 'orders_branch_status_completed_index');
        });

        Schema::table('payments', function (Blueprint $table) {
            $table->dateTime('paid_at_utc')->nullable()->after('amount_cents');
            $table->foreignId('recorded_by')->nullable()->after('paid_at_utc')->constrained('users')->restrictOnDelete();
            $table->index(['status', 'paid_at_utc'], 'payments_status_paid_index');
        });
    }

    public function down(): void
    {
        Schema::table('payments', function (Blueprint $table) {
            $table->dropIndex('payments_status_paid_index');
            $table->dropConstrainedForeignId('recorded_by');
            $table->dropColumn('paid_at_utc');
        });

        Schema::table('orders', function (Blueprint $table) {
            $table->dropIndex('orders_branch_status_completed_index');
            $table->dropConstrainedForeignId('completed_by');
            $table->dropColumn('completed_at_utc');
        });

        Schema::dropIfExists('pickup_tokens');
    }
};
