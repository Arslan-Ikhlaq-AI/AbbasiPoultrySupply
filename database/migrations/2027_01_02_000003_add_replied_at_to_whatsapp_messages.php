<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('whatsapp_messages', function (Blueprint $table) {
            // When our reply went out. Replies are counted per month so the app
            // stays inside the replies Meta gives for free.
            $table->timestamp('replied_at')->nullable()->index();
        });
    }

    public function down(): void
    {
        Schema::table('whatsapp_messages', function (Blueprint $table) {
            $table->dropIndex(['replied_at']);
            $table->dropColumn('replied_at');
        });
    }
};
