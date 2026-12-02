<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('customers', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            // Digits with country code, same shape as vendors, so WhatsApp orders can be matched.
            $table->string('phone', 20)->unique();
            $table->string('contact_person')->nullable();
            $table->string('address', 500)->nullable();
            $table->string('area')->nullable();
            $table->text('notes')->nullable();
            // What the customer already owed us when we started using the app.
            $table->decimal('opening_balance', 14, 2)->default(0);
            // Warn when the customer owes more than this (null = no limit).
            $table->decimal('credit_limit', 14, 2)->nullable();
            $table->boolean('is_active')->default(true);
            // Created automatically from WhatsApp; name/address still to be checked.
            $table->boolean('needs_review')->default(false);
            $table->string('source', 20)->default('manual'); // manual | whatsapp
            $table->timestamps();
        });

        // The rate we sell at on a day (one per poultry type).
        Schema::create('selling_rates', function (Blueprint $table) {
            $table->id();
            $table->date('rate_date');
            $table->string('poultry_type', 20);
            $table->decimal('rate', 10, 2);
            $table->foreignId('set_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique(['rate_date', 'poultry_type']);
        });

        Schema::create('drivers', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('phone', 20)->unique();
            // The login the driver uses in the mobile app.
            $table->foreignId('user_id')->nullable()->unique()->constrained()->nullOnDelete();
            $table->string('license_number')->nullable();
            $table->text('notes')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        Schema::create('vehicles', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->string('plate_number', 30)->unique();
            $table->unsignedInteger('capacity_kg')->nullable();
            $table->text('notes')->nullable();
            $table->boolean('is_active')->default(true);
            $table->timestamps();
        });

        // A driver + a vehicle for one day. Pickups and orders are assigned to a trip.
        Schema::create('trips', function (Blueprint $table) {
            $table->id();
            $table->date('trip_date');
            $table->foreignId('driver_id')->constrained()->restrictOnDelete();
            $table->foreignId('vehicle_id')->constrained()->restrictOnDelete();
            $table->string('status', 20)->default('planned'); // planned | dispatched | completed
            $table->timestamp('dispatched_at')->nullable();
            $table->timestamp('completed_at')->nullable();
            $table->string('note', 500)->nullable();
            $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamps();

            $table->unique(['trip_date', 'driver_id']);
            $table->unique(['trip_date', 'vehicle_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('trips');
        Schema::dropIfExists('vehicles');
        Schema::dropIfExists('drivers');
        Schema::dropIfExists('selling_rates');
        Schema::dropIfExists('customers');
    }
};
