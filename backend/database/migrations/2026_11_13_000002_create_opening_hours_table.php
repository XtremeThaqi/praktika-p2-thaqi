<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('opening_hours', function (Blueprint $table) {
            $table->id();
            $table->foreignId('branch_id')->constrained()->restrictOnDelete();
            $table->unsignedTinyInteger('weekday');
            $table->time('opens_at');
            $table->time('closes_at');
            $table->boolean('closes_next_day')->default(false);
            $table->timestamps();

            $table->unique(['branch_id', 'weekday', 'opens_at']);
            $table->index(['branch_id', 'weekday', 'opens_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('opening_hours');
    }
};
