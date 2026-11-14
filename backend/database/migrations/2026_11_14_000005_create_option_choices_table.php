<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        $sqlite = DB::getDriverName() === 'sqlite';
        $id = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY';
        $fk = $sqlite ? 'INTEGER' : 'BIGINT UNSIGNED';
        $engine = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';
        // Inline CHECKs work on both engines, including SQLite without ALTER CHECK support.
        DB::statement(<<<SQL
            CREATE TABLE option_choices (id $id,
            option_group_id $fk NOT NULL,
            name VARCHAR(160) NOT NULL,
            slug VARCHAR(160) NOT NULL,
            sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 65535),
            created_at DATETIME NULL,
            updated_at DATETIME NULL,
            price_delta_cents INTEGER NOT NULL DEFAULT 0 CHECK (price_delta_cents BETWEEN -1000000 AND 1000000),
            is_available BOOLEAN NOT NULL DEFAULT 1 CHECK (is_available IN (0,1)),
            UNIQUE(option_group_id,slug),
            FOREIGN KEY(option_group_id) REFERENCES option_groups(id) ON DELETE RESTRICT)$engine
            SQL);
        DB::statement('CREATE INDEX option_choices_sort_0 ON option_choices (option_group_id,sort_order,id)');
    }

    public function down(): void
    {
        Schema::dropIfExists('option_choices');
    }
};
