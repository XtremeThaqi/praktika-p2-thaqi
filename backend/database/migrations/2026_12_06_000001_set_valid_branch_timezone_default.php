<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

/**
 * "Europe/Pristina" is not an IANA timezone name, so PHP and browsers reject it
 * and branches created with it never got an open or closed status. Kosovo
 * uses Europe/Belgrade (same offset and daylight-saving rules).
 */
return new class extends Migration
{
    public const INVALID = 'Europe/Pristina';

    public const VALID = 'Europe/Belgrade';

    public function up(): void
    {
        Schema::table('branches', function (Blueprint $table) {
            $table->string('timezone', 64)->default(self::VALID)->change();
        });

        DB::table('branches')->where('timezone', self::INVALID)->update(['timezone' => self::VALID]);
    }

    public function down(): void
    {
        // Only the default goes back; rows already moved to a valid name stay valid.
        Schema::table('branches', function (Blueprint $table) {
            $table->string('timezone', 64)->default(self::INVALID)->change();
        });
    }
};
