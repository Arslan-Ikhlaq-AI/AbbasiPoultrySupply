# Abbasi Poultry Supply

Laravel 13 + React (Inertia, TypeScript, Tailwind, shadcn/ui) application with built-in authentication.

## Features

- Registration, login, logout
- Email verification
- Password reset
- Two-factor authentication and passkeys
- Profile, password and appearance settings
- Pest test suite

## Requirements

- PHP 8.3+ (with `pdo_sqlite`)
- Composer
- Node.js 22+ and npm

## Setup (fresh clone)

```bash
composer run setup
```

This installs PHP and npm dependencies, creates `.env`, generates the app key,
runs migrations (creating `database/database.sqlite`) and builds the frontend.

## Run locally

```bash
composer run dev
```

This starts the PHP server, queue worker, log tail and Vite together.
Open the URL printed by the `server` process (http://localhost:8001 with the current `.env`).

## Email in local development

`MAIL_MAILER=log`, so emails (verification links, password resets) are written to
`storage/logs/laravel.log` instead of being sent. Open the link from the log to verify
a new account, or set real SMTP credentials in `.env`.

## Tests

```bash
php artisan test
```

## Using MySQL instead of SQLite

Update `.env`:

```dotenv
DB_CONNECTION=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_DATABASE=abbasipoultrysupply
DB_USERNAME=your_user
DB_PASSWORD=your_password
```

Then create the database and run `php artisan migrate`.
