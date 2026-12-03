<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    /**
     * A leader can read a person's password back (the Admin screen), so the password is also kept
     * encrypted with the app key. Only passwords set from here on are kept: earlier ones exist only
     * as hashes, so those people get a new one first. Sign-in itself still uses the hash and lookup.
     */
    public function up(): void
    {
        Schema::table('members', function (Blueprint $table) {
            $table->text('password_encrypted')->nullable();
        });
    }

    /**
     * Reverse the migrations.
     */
    public function down(): void
    {
        Schema::table('members', function (Blueprint $table) {
            $table->dropColumn('password_encrypted');
        });
    }
};
