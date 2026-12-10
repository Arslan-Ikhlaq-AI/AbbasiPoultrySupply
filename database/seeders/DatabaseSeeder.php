<?php

namespace Database\Seeders;

use App\Enums\UserRole;
use App\Models\User;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

class DatabaseSeeder extends Seeder
{
    use WithoutModelEvents;

    /**
     * Seed the application's database.
     */
    public function run(): void
    {
        // Default owner account for local development.
        // Change this password (Settings → Security) before using the app for real.
        User::updateOrCreate(
            ['email' => 'admin@abbasipoultrysupply.com'],
            [
                'name' => 'Admin',
                'role' => UserRole::Admin,
                'password' => 'password',
                'email_verified_at' => now(),
            ],
        );
    }
}
