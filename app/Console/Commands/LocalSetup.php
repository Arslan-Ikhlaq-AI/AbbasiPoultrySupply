<?php

namespace App\Console\Commands;

use App\Enums\UserRole;
use App\Models\User;
use Illuminate\Console\Attributes\Description;
use Illuminate\Console\Attributes\Signature;
use Illuminate\Console\Command;
use Illuminate\Support\Facades\File;
use Illuminate\Support\Facades\Hash;

/**
 * Makes the local (offline) copy on the office computer ready, once: the
 * database file, its tables, the backup folder, and the data to start from (a
 * backup downloaded from the live system, or an empty system with one owner).
 * Run by local\setup.bat; safe to run again.
 */
#[Signature('local:setup {--backup= : The backup folder downloaded from the live system, to start from}')]
#[Description('Make the local (offline) copy on this computer ready')]
class LocalSetup extends Command
{
    public function handle(): int
    {
        if (! config('backup.local') || config('database.default') !== 'sqlite') {
            $this->error('This is not the local copy. In the .env file it needs LOCAL_COPY=true and DB_CONNECTION=sqlite (copy local/env.local to .env).');

            return self::FAILURE;
        }

        $missing = array_filter(['pdo_sqlite', 'mbstring', 'openssl', 'fileinfo'], fn (string $extension): bool => ! extension_loaded($extension));

        if ($missing !== []) {
            $this->error('PHP misses: '.implode(', ', $missing).'. Switch these extensions on in php.ini, then run the setup again.');

            return self::FAILURE;
        }

        foreach (['zip' => 'downloading a backup as one zip file', 'gd' => 'reports as PDF'] as $extension => $use) {
            if (! extension_loaded($extension)) {
                $this->warn("PHP has no \"{$extension}\" extension: {$use} will not work. Everything else does.");
            }
        }

        if (empty(config('app.key'))) {
            $this->call('key:generate', ['--force' => true]);
        }

        $database = (string) config('database.connections.sqlite.database');

        if (! File::exists($database)) {
            File::ensureDirectoryExists(dirname($database));
            File::put($database, '');
        }

        $this->call('migrate', ['--force' => true]);

        $folder = (string) config('backup.folder');
        File::ensureDirectoryExists($folder);

        $backup = $this->option('backup');

        if ($backup === null && User::query()->doesntExist() && $this->input->isInteractive()) {
            $this->newLine();
            $this->line('To start with the data of the live system: download a backup there (Backup & import,');
            $this->line('"Everything", "Download as one zip file"), unpack it, and drag the unpacked folder into this window.');
            $backup = $this->ask('The backup folder (or just press Enter to start with an empty system)');
        }

        $backup = trim((string) $backup, " \t\"'");

        if ($backup !== '' && $this->call('backup:import', ['folder' => $backup]) !== self::SUCCESS) {
            return self::FAILURE;
        }

        if (User::query()->doesntExist()) {
            if (! $this->input->isInteractive()) {
                $this->error('There is nobody to log in as. Run the setup again with a backup of the live system.');

                return self::FAILURE;
            }

            $this->newLine();
            $this->line('An empty system needs one owner to log in.');
            $this->owner();
        }

        $this->newLine();
        $this->info('Ready.');
        $this->line('  Start the system:   local\start.bat   (then open http://localhost:8000)');
        $this->line('  Log in with:        '.($backup !== '' ? 'the same email and password as on the live system' : 'the email and password of the owner'));
        $this->line('  Backups are saved:  '.$folder);

        return self::SUCCESS;
    }

    private function owner(): void
    {
        $name = (string) $this->ask('Name');
        $email = strtolower(trim((string) $this->ask('Email (used to log in)')));
        $password = (string) $this->secret('Password (at least 8 letters or numbers)');

        if ($name === '' || ! filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 8) {
            $this->error('A name, a real email address and a password of at least 8 characters are needed. Try again.');
            $this->owner();

            return;
        }

        $user = new User;
        $user->forceFill([
            'name' => $name,
            'email' => $email,
            'password' => Hash::make($password),
            'role' => UserRole::Admin,
            'is_active' => true,
            'email_verified_at' => now(),
        ])->save();
    }
}
