<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('pickup_slots', function (Blueprint $t) {
            $t->id();
            $t->foreignId('branch_id')->constrained()->restrictOnDelete();
            $t->dateTime('starts_at_utc');
            $t->dateTime('ends_at_utc');
            $t->unsignedInteger('capacity');
            $t->unsignedInteger('reserved_count')->default(0);
            $t->timestamps();
            $t->unique(['branch_id', 'starts_at_utc']);
            $t->unique(['id', 'branch_id']);
            $t->index(['branch_id', 'starts_at_utc', 'ends_at_utc']);
        });
        $this->createPickupSlotConstraints();
        Schema::create('orders', function (Blueprint $t) {
            $t->id();
            $t->foreignId('branch_id')->constrained()->restrictOnDelete();
            $t->foreignId('customer_id')->constrained('users')->restrictOnDelete();
            $t->foreignId('pickup_slot_id')->nullable();
            $t->string('pickup_mode', 16);
            $t->dateTime('requested_pickup_at_utc')->nullable();
            $t->dateTime('estimated_ready_at_utc')->nullable();
            $t->string('status', 32)->default('pending');
            $t->unsignedInteger('status_version')->default(1);
            $t->unsignedInteger('total_cents');
            $t->timestamps();
            $t->index(['customer_id', 'created_at']);
            $t->index(['branch_id', 'status', 'created_at']);
        });
        Schema::table('orders', function (Blueprint $t) {
            $t->foreign(['pickup_slot_id', 'branch_id'])->references(['id', 'branch_id'])->on('pickup_slots')->restrictOnDelete();
        });
        Schema::create('order_items', function (Blueprint $t) {
            $t->id();
            $t->foreignId('order_id')->constrained()->restrictOnDelete();
            $t->foreignId('product_id')->constrained()->restrictOnDelete();
            $t->string('product_name_snapshot', 160);
            $t->unsignedInteger('quantity');
            $t->unsignedInteger('unit_price_cents');
            $t->unsignedInteger('line_total_cents');
            $t->string('note', 500)->nullable();
            $t->timestamps();
            $t->index('order_id');
        });
        Schema::create('order_item_options', function (Blueprint $t) {
            $t->id();
            $t->foreignId('order_item_id')->constrained()->restrictOnDelete();
            $t->foreignId('option_choice_id')->constrained()->restrictOnDelete();
            $t->string('group_name_snapshot', 160);
            $t->string('choice_name_snapshot', 160);
            $t->integer('price_delta_cents_snapshot');
            $t->index('order_item_id');
        });
        Schema::create('order_status_history', function (Blueprint $t) {
            $t->id();
            $t->foreignId('order_id')->constrained()->restrictOnDelete();
            $t->foreignId('changed_by')->nullable()->constrained('users')->restrictOnDelete();
            $t->unsignedInteger('version');
            $t->string('from_status', 32)->nullable();
            $t->string('to_status', 32);
            $t->dateTime('changed_at_utc');
            $t->unique(['order_id', 'version']);
        });
        Schema::create('payments', function (Blueprint $t) {
            $t->id();
            $t->foreignId('order_id')->unique()->constrained()->restrictOnDelete();
            $t->string('status', 32)->default('unpaid');
            $t->unsignedInteger('amount_cents');
            $t->timestamps();
        });
        Schema::create('idempotency_keys', function (Blueprint $t) {
            $t->id();
            $t->foreignId('user_id')->constrained()->restrictOnDelete();
            $t->foreignId('branch_id')->constrained()->restrictOnDelete();
            $t->foreignId('order_id')->nullable()->constrained()->restrictOnDelete();
            $t->string('key', 128);
            $t->string('request_hash', 64);
            $t->dateTime('expires_at');
            $t->timestamps();
            $t->unique(['user_id', 'key']);
            $t->index('expires_at');
        });
    }

    public function down(): void
    {
        $this->dropPickupSlotConstraints();
        foreach (['idempotency_keys', 'payments', 'order_status_history', 'order_item_options', 'order_items', 'orders', 'pickup_slots'] as $table) {
            Schema::dropIfExists($table);
        }
    }

    private function createPickupSlotConstraints(): void
    {
        if (DB::getDriverName() === 'sqlite') {
            DB::unprepared("CREATE TRIGGER pickup_slots_capacity_insert BEFORE INSERT ON pickup_slots BEGIN SELECT RAISE(ABORT, 'pickup slot capacity invariant violated') WHERE NEW.capacity <= 0 OR NEW.reserved_count < 0 OR NEW.reserved_count > NEW.capacity; END");
            DB::unprepared("CREATE TRIGGER pickup_slots_capacity_update BEFORE UPDATE OF capacity, reserved_count ON pickup_slots BEGIN SELECT RAISE(ABORT, 'pickup slot capacity invariant violated') WHERE NEW.capacity <= 0 OR NEW.reserved_count < 0 OR NEW.reserved_count > NEW.capacity; END");

            return;
        }

        if ($this->isTiDb()) {
            // TiDB has no triggers; one CHECK enforces the same rule on insert and update.
            DB::statement('ALTER TABLE pickup_slots ADD CONSTRAINT pickup_slots_capacity_check CHECK (capacity > 0 AND reserved_count >= 0 AND reserved_count <= capacity)');

            return;
        }

        DB::unprepared("CREATE TRIGGER pickup_slots_capacity_insert BEFORE INSERT ON pickup_slots FOR EACH ROW BEGIN IF NEW.capacity <= 0 OR NEW.reserved_count < 0 OR NEW.reserved_count > NEW.capacity THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'pickup slot capacity invariant violated'; END IF; END");
        DB::unprepared("CREATE TRIGGER pickup_slots_capacity_update BEFORE UPDATE ON pickup_slots FOR EACH ROW BEGIN IF NEW.capacity <= 0 OR NEW.reserved_count < 0 OR NEW.reserved_count > NEW.capacity THEN SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'pickup slot capacity invariant violated'; END IF; END");
    }

    private function dropPickupSlotConstraints(): void
    {
        if ($this->isTiDb()) {
            return; // The CHECK goes with its table.
        }

        DB::unprepared('DROP TRIGGER IF EXISTS pickup_slots_capacity_insert');
        DB::unprepared('DROP TRIGGER IF EXISTS pickup_slots_capacity_update');
    }

    private function isTiDb(): bool
    {
        return DB::getDriverName() !== 'sqlite' && str_contains((string) DB::scalar('select version()'), 'TiDB');
    }
};
