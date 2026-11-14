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
            CREATE TABLE menu_categories (id $id,
            branch_id $fk NOT NULL,
            name VARCHAR(160) NOT NULL,
            slug VARCHAR(160) NOT NULL,
            sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 65535),
            created_at DATETIME NULL,
            updated_at DATETIME NULL,
            description TEXT NULL,
            is_active BOOLEAN NOT NULL DEFAULT 1 CHECK (is_active IN (0,1)),
            UNIQUE(branch_id,slug),
            UNIQUE(id,branch_id),
            FOREIGN KEY(branch_id) REFERENCES branches(id) ON DELETE RESTRICT)$engine
            SQL);
        DB::statement('CREATE INDEX menu_categories_sort_0 ON menu_categories (branch_id,sort_order,id)');
    }

    public function down(): void
    {
        Schema::dropIfExists('menu_categories');
    }
};
