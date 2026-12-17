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
        // The one that compares two columns is a table CHECK: MySQL and TiDB refuse it on a column.
        DB::statement(<<<SQL
            CREATE TABLE product_option_groups (id $id,
            branch_id $fk NOT NULL,
            product_id $fk NOT NULL,
            option_group_id $fk NOT NULL,
            min_selections INTEGER NOT NULL DEFAULT 0 CHECK (min_selections BETWEEN 0 AND 20),
            max_selections INTEGER NOT NULL DEFAULT 1,
            sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 65535),
            created_at DATETIME NULL,
            updated_at DATETIME NULL,
            CHECK (max_selections BETWEEN min_selections AND 20),
            UNIQUE(product_id,option_group_id),
            FOREIGN KEY(product_id,branch_id) REFERENCES products(id,branch_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
            FOREIGN KEY(option_group_id,branch_id) REFERENCES option_groups(id,branch_id) ON DELETE RESTRICT ON UPDATE RESTRICT)$engine
            SQL);
        DB::statement('CREATE INDEX product_option_groups_sort_0 ON product_option_groups (product_id,sort_order,id)');
        DB::statement('CREATE INDEX product_option_groups_sort_1 ON product_option_groups (option_group_id,branch_id)');
    }

    public function down(): void
    {
        Schema::dropIfExists('product_option_groups');
    }
};
