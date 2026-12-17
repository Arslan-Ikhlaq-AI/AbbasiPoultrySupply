<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        // Messages from the contact form on the public website.
        Schema::create('contact_requests', function (Blueprint $table) {
            $table->id();
            $table->string('name', 100);
            // Digits with country code, same shape as customers.
            $table->string('phone', 20)->index();
            $table->string('topic', 20); // wholesale | shop | other
            $table->text('message');
            // When someone in the office dealt with it, and who. Null = still waiting.
            $table->timestamp('done_at')->nullable()->index();
            $table->foreignId('done_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('contact_requests');
    }
};
