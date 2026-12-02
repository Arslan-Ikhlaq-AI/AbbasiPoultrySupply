# Abbasi Poultry Supply

Laravel 13 + React (Inertia, TypeScript, Tailwind, shadcn/ui) application with built-in authentication.

## Features

- Registration, login, logout
- Email verification (currently switched off; see `app/Models/User.php`)
- Password reset
- Two-factor authentication and passkeys
- Profile, password and appearance settings
- **Vendors**: the farms you buy from (name, phone/WhatsApp, contact person, location, notes)
- **Daily rates**: live bird rate per vendor per day (Rs/kg), lowest first, with change vs. last rate
  and a "still to call" list. Enter rates by hand or let vendors send them on WhatsApp
- **WhatsApp webhook**: messages like `RATE 520` from a registered vendor's number become that day's rate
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

## Daily rates and WhatsApp

Rates are stored once per vendor per day; saving again (by hand or by a new WhatsApp message)
replaces that day's rate. "Today" uses `APP_TIMEZONE` (set to `Asia/Karachi` in `.env`).

### Message format vendors send

```
RATE 520
RATE 518.50 QTY 1500
RATE 520 QTY 900 NOTE ready after 4pm
```

Case, `Rs`, `:` / `=` and commas are all accepted, as are the Urdu word `ریٹ` and Urdu digits.
The message must come from the phone number saved on the vendor; numbers are compared in
international format (`0300 1234567` and `+92 300 1234567` are the same vendor).
Every message, saved or not, is listed on the **WhatsApp** page with the reason.

### Connecting WhatsApp (Meta Cloud API)

1. Create a Business app at https://developers.facebook.com/apps and add the WhatsApp product.
2. Fill in `.env`, then run `php artisan config:clear`:

    | Key                        | Where it comes from                                                      |
    | -------------------------- | ------------------------------------------------------------------------ |
    | `WHATSAPP_VERIFY_TOKEN`    | Any secret text you choose (already generated in `.env`)                 |
    | `WHATSAPP_APP_SECRET`      | App settings → Basic → App secret (turns on signature checking)          |
    | `WHATSAPP_ACCESS_TOKEN`    | WhatsApp → API Setup, or a System user token (optional: enables replies) |
    | `WHATSAPP_PHONE_NUMBER_ID` | WhatsApp → API Setup (optional: enables replies)                         |

3. In WhatsApp → Configuration → Webhook, set the callback URL to
   `https://<your-domain>/webhooks/whatsapp` with the same verify token, then subscribe to **messages**.
   Meta needs a public HTTPS URL. For local testing run `composer tunnel` in a second terminal
   (ngrok, limited by `ngrok-whatsapp.yml` so only `/webhooks/whatsapp` is reachable); the
   WhatsApp page then shows the public callback URL to copy.

Without Meta set up you can still try the format with the **Send a test message** box on the WhatsApp page.

Optional demo data (7 sample vendors with a week of rates). Only load it into a database you don't mind filling:

```bash
php artisan db:seed --class=DemoPurchasingSeeder
```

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
