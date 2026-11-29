<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Log of every incoming WhatsApp message and what the app did with it.
        Schema::create('whatsapp_messages', function (Blueprint $table) {
            $table->id();
            $table->string('wa_message_id')->nullable()->unique(); // Meta's id; stops duplicates
            $table->string('from_phone', 20);
            $table->string('contact_name')->nullable();
            $table->foreignId('vendor_id')->nullable()->constrained()->nullOnDelete();
            $table->text('body')->nullable();
            $table->string('source', 20)->default('webhook'); // webhook | test
            $table->string('status', 30); // saved | unknown_vendor | inactive_vendor | invalid_format | unsupported
            $table->string('error')->nullable();
            $table->foreignId('daily_rate_id')->nullable()->constrained()->nullOnDelete();
            $table->timestamp('received_at');
            $table->timestamps();

            $table->index('received_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('whatsapp_messages');
    }
};
