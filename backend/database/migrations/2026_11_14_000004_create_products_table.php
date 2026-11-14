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
            CREATE TABLE products (id $id,
            branch_id $fk NOT NULL,
            menu_category_id $fk NOT NULL,
            station_id $fk NULL,
            name VARCHAR(160) NOT NULL,
            slug VARCHAR(160) NOT NULL,
            sort_order INTEGER NOT NULL DEFAULT 0 CHECK (sort_order BETWEEN 0 AND 65535),
            created_at DATETIME NULL,
            updated_at DATETIME NULL,
            description TEXT NULL,
            image_path VARCHAR(255) NULL,
            ingredients TEXT NULL,
            allergens TEXT NULL,
            price_cents INTEGER NOT NULL CHECK (price_cents BETWEEN 0 AND 1000000),
            prep_minutes INTEGER NOT NULL DEFAULT 0 CHECK (prep_minutes BETWEEN 0 AND 240),
            is_available BOOLEAN NOT NULL DEFAULT 1 CHECK (is_available IN (0,1)),
            UNIQUE(branch_id,slug),
            UNIQUE(id,branch_id),
            FOREIGN KEY(branch_id) REFERENCES branches(id) ON DELETE RESTRICT,
            FOREIGN KEY(menu_category_id,branch_id) REFERENCES menu_categories(id,branch_id) ON DELETE RESTRICT ON UPDATE RESTRICT,
            FOREIGN KEY(station_id,branch_id) REFERENCES stations(id,branch_id) ON DELETE RESTRICT ON UPDATE RESTRICT)$engine
            SQL);
        DB::statement('CREATE INDEX products_sort_0 ON products (branch_id,is_available,sort_order,id)');
        DB::statement('CREATE INDEX products_sort_1 ON products (menu_category_id,sort_order,id)');
        DB::statement('CREATE INDEX products_sort_2 ON products (station_id,branch_id)');
    }

    public function down(): void
    {
        Schema::dropIfExists('products');
    }
};
