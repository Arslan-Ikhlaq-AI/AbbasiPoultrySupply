# Abbasi Poultry Supply

Poultry supply management: vendor rates, purchase planning, customer orders, drivers and vehicles,
deliveries, payment collection, warehouse stock and settlement reports, with WhatsApp automation,
a REST API for the mobile app, and outgoing webhooks.

Laravel 13 + React (Inertia, TypeScript, Tailwind, shadcn/ui).

## The working day

The menu follows the day from top to bottom. The **Today** page shows the same steps as a checklist, with
the next thing to do highlighted.

| Step       | Page                                                           | What happens                                                                                                                                       |
| ---------- | -------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Buy     | **Vendor rates**                                               | Vendors and brokers send rates on WhatsApp (or you type them). Compare per type, cheapest first, and tick who you buy from today.                  |
|            | **Purchase plan**                                              | On top: what customers ordered and how much is still to buy. Then three steps: **1 Buy** (press a vendor of the day to add it), **2 Give to driver** (press the driver's name; it shows in the driver's app at once), **3 Collect**. The step to do next is orange, a finished one is green. |
|            | **Vendors**                                                    | Vendors and brokers, what you owe each, and payments to them.                                                                                      |
| 2. Sell    | **Orders**                                                     | Orders arrive on WhatsApp or are typed in. Set the day's selling rates, give orders to drivers or trips (they show in the app at once), follow delivery and payment. |
| 3. Deliver | **Trips & drivers**                                            | Make trips (created date, delivery date, vehicle, one or more drivers), give them vendors and orders. The driver sees them in the app at once. |
|            | **Drivers & vehicles**                                         | Who and what you have; create a driver's app login here.                                                                                           |
| 4. Money   | **Payments**                                                   | The Munshi's page: who owes what, for which deliveries; record full or part payments.                                                              |
|            | **Customers**                                                  | Details, order history, payment history, balance, credit limit.                                                                                    |
|            | **Reports**                                                    | Delivery settlement, collection settlement and a financial summary, per day, week or month. Excel (CSV) download and print / save as PDF.          |
| 5. Stock   | **Warehouse**                                                  | What is in the shed and what is still out with drivers; returns, losses and corrections, each with who and why.                                    |
|            | **Bulk purchase**                                              | Special days (Ramadan): buy straight into the warehouse with no delivery.                                                                          |
| Setup      | **WhatsApp**, **Staff logins**, **Webhooks**, **Activity log** |                                                                                                                                                    |

Every page has the same top bar: the menu button (or Ctrl+B), English / Urdu, light / dark, and the
signed-in person's menu (profile, security, appearance, log out).

### Languages

English and Urdu (right-to-left). The choice is kept in the `locale` cookie.

- Wrap UI text in `t('...')` (`@/lib/i18n`) in React and `__('...')` in PHP, using `:name` for values. The English
  text is the key.
- Add the Urdu to `lang/ur.json`; anything missing shows in English. Validation messages are in `lang/ur/`.
- Use `ms-`/`me-`/`ps-`/`pe-`/`start-`/`end-`/`text-start` classes instead of left/right so pages mirror correctly.
- Saved data stays as it was written: the activity log, WhatsApp replies, CSV files and the API are in English.

Drivers get their own phone-sized screen (**My tasks**) with the same data and actions as the mobile API.

### Trips

A trip is one vehicle with one or more drivers, a **created date** and a **delivery date**. Every driver has their own row in
`trips` (`trip_date` is the delivery date, `shift` their turn with the vehicle); rows with the same vehicle and delivery date
are one trip. Work is given to a trip or to a driver; a driver without a trip gets one first.

- Vendors show in the driver app on the created date and on the delivery date. They have no fixed order.
- Customers show on the delivery date only, and have to be delivered in route order.
- **End trip** is one step. What is left on the vehicle goes back to the warehouse (the number is filled in; type
  less and the difference is saved as a loss), and what was delivered beyond what was on the vehicle is taken from the
  warehouse by itself, so an ended trip never has stock. The office can also end a trip that still has open work by
  taking that work back.

### Shortcuts for the daily work

- **Giving is sending**: work given to a driver shows on their phone at once. There is no Confirm or Send step.
- **Orders → Quick sheet**: every customer in one table; each row with a number becomes an order. **Same as last day**
  copies the last day's orders for the customers who have none yet.
- **Purchase plan → Fill the plan for me**: adds one pickup per type for what is still missing, from the cheapest vendor
  rate of the day (a rate chosen on the rates page wins).
- **Usual driver** (on the customer): a new order goes to that driver's trip of the day by itself.
- **Trips → Same trips as last day**: the same drivers on the same vehicles.
- **Collect money → Paid in full, cash**: two presses on the same button, no form.
- **Close the day**: the four things that finish a day, in order, each with one button. Trips with nothing left to do
  end together with one press.

### Poultry types and units

| Type    | Dealt in         | Stored in | Shown as                                                          |
| ------- | ---------------- | --------- | ----------------------------------------------------------------- |
| Broiler | maund            | kg        | `10 maund (400 kg)` bought, `10 maund (380 kg)` for a customer    |
| Breeder | kg               | kg        | `50 kg`                                                           |
| Layer   | piece            | pieces    | pieces                                                            |

Broiler is dealt in maund only (1 maund = 40 kg): every page types and shows its quantities, rates and discounts in
maund, with the kg beside it, so 10 kg is 0.25 maund. CSV files are in maund too. The database and the API keep kg and
Rs per kg (4 decimals, so a rate per maund comes back exactly as typed). Convert with `PoultryType` in PHP
(`toTrade`, `rateToTrade`, `format`, `formatRate`) and `@/lib/poultry` in React (`formatQty`, `formatQtyLong`,
`rateText`, `toBaseRate`); never print a stored broiler number directly.

**Broiler weight loss.** Broiler loses weight on the way to the customer. The standard is 2 kg per maund: a maund is
bought as 40 kg and delivered as 38 kg, and the customer pays for the full maund (`Unit::KG_PER_MAUND`,
`Unit::DELIVERY_KG_PER_MAUND`; the same two numbers are in `@/lib/poultry` and `mobile/src/format.ts`).

- Broiler is counted in maund from the vendor to the customer and stored at 40 kg per maund everywhere, orders and
  deliveries included. So 10 maund collected and 10 maund delivered leaves the vehicle empty, the bill is 10 maund,
  and nobody has to write down the 20 kg as a loss.
- Only the kg shown beside a customer's maund is the lighter one. Use `PoultryType::formatDelivery` /
  `deliveryWeight` in PHP, `formatDeliveryQty` and `<QuantityInput delivery>` in React, `deliveryQuantity` in the
  mobile app, wherever a quantity is ordered by or delivered to a customer. Pickups, purchases and stock keep `format`.
- A customer who writes kg on WhatsApp means weight in the hand: `ORDER BROILER 190 KG` is 5 maund
  (`PoultryType::soldToBase`).
- **More weight loss than the standard.** The last customer was to get 1 maund (38 kg) and the vehicle had only
  30 kg. On **Delivered** the driver presses **kg**, types 30 and ticks **The vehicle had no more**: the customer is
  billed for the 30 kg, and what the trip still shows of broiler (8 kg here) is saved as a loss with the reason
  "Weight loss" at once, so the vehicle is empty. The loss belongs to that delivery and goes away when the delivery is
  reopened or deleted (`OrderService::deliver`, `StockService::SHORT_AT_DELIVERY`).
- **Something is left.** Without the tick the rest stays on the vehicle. On **End trip** the driver types what really
  came off (maund, or kg on the scale); what is missing is saved as weight loss too (`StockService::SHORT_AT_UNLOADING`).
- **Less or more than the order.** The bill always follows what was handed over.
- On the driver's vehicle page everything after the road shows at 38 kg a maund; only what was just collected or
  loaded shows at 40. "Standard weight loss" (2 kg a maund) and "Weight loss in all" make the kg add up.

### Roles

| Role             | Can do                                                                               |
| ---------------- | ------------------------------------------------------------------------------------ |
| Owner / Admin    | Everything, including staff logins, webhooks, the activity log and removing payments |
| Manager          | Rates, purchasing, orders, drivers, stock, payments, reports                         |
| Cashier (Munshi) | Payments, customers (read only), reports, the Today page                             |
| Driver           | Only their own tasks (web screen and mobile API)                                     |

Public registration is switched off: the owner creates logins on the **Staff logins** page. To switch it
back on, re-enable `Features::registration()` in `config/fortify.php` and restore `resources/js/pages/auth/register.tsx`
from git history.

## Requirements

- PHP 8.3+ (with `pdo_sqlite`)
- Composer
- Node.js 22+ and npm

## Setup (fresh clone)

```bash
composer run setup
php artisan db:seed          # creates the owner login below
```

`composer run setup` installs PHP and npm dependencies, creates `.env`, generates the app key, runs migrations
(creating `database/database.sqlite`) and builds the frontend.

Owner login for local development: `admin@abbasipoultrysupply.com` / `password`.
**Change this password (Settings → Security) before using the app for real.**

After pulling new code into an existing install: `composer install && npm install && php artisan migrate && npm run build`.

## Run locally

```bash
composer run dev
```

This starts the PHP server, queue worker, log tail and Vite together.
Open the URL printed by the `server` process (http://localhost:8001 with the current `.env`).

### Working without internet (the local copy)

The same system can run on one Windows computer in the office, on SQLite, with no internet. It saves the work
of each day into a backup folder (one folder per day), and the live system imports that folder on
**Setup → Backup & import**. Step by step: [docs/LOCAL-SETUP.md](docs/LOCAL-SETUP.md).

### Demo data (optional)

One complete working day plus yesterday: vendors, rates, customers, drivers, a purchase plan, orders (typed
and from WhatsApp), deliveries, payments and stock. Only load it into a database you don't mind filling:

```bash
php artisan db:seed --class=DemoDataSeeder
```

It adds `manager@`, `munshi@` and `driver@abbasipoultrysupply.com` (password `password`) to try the roles.

## Branches

| Branch        | For                                                       |
| ------------- | --------------------------------------------------------- |
| `dev`         | The dev site. New work goes here first, to try it.        |
| `main`        | The live app.                                             |
| `local-setup` | The Windows computer that works without internet.         |

All three hold the same code; only the `.env` file on each machine differs (`LOCAL_COPY=true` on the Windows
computer). Move work in this order: `dev` → `main` → `local-setup`. Keep `main` and `local-setup` on the same
version, or the live system refuses the backup of the local copy.

## On the server

Two background processes must run for webhooks, WhatsApp replies and backups:

```bash
php artisan queue:work                                                   # keep running (Supervisor / systemd)
* * * * * cd /path/to/app && php artisan schedule:run >> /dev/null 2>&1   # cron
```

| Scheduled command            | When            | What                                                                                                                                                       |
| ---------------------------- | --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `php artisan app:backup`     | 02:00 daily     | Copies the database to `storage/app/backups` (SQLite copy or `mysqldump`); keeps 14 days (`--keep=30` to change). Copy that folder off the server as well. |
| `php artisan webhooks:retry` | Every 5 minutes | Sends webhook deliveries that are still waiting                                                                                                            |

Set `APP_ENV=production`, `APP_DEBUG=false` and a real `APP_URL` (https). In production, passwords must be
12+ characters with mixed case, numbers and symbols.

## WhatsApp

Vendors send rates and customers send orders to your WhatsApp Business number. The sender's phone number
decides what a message means:

- a **vendor's** saved number → daily rates
- a **customer's** saved number → an order
- an **unknown** number that says "order" → a new customer is created and the order waits to be checked

Numbers are compared in international format (`0300 1234567` and `+92 300 1234567` are the same).
Anything unclear is not guessed: it appears on the **WhatsApp** page under "Needs your attention". The same
message delivered twice, or the same order sent again within 10 minutes, creates nothing new.

### Vendor rate templates

```
BROILER 20800 MAUND      Rs per maund, 40 kg (saved as Rs 520/kg)
BROILER 520              Rs per kg
BREEDER 410              Rs per kg
LAYER 350                Rs per piece
BROILER 20800 MAUND QTY 1500 NOTE ready after 4pm
```

The farm to collect from, one line each (optional; it applies to every rate in the message):

```
BROILER 20800 MAUND
FARM Al-Noor Farm                 farm name
ADDRESS Sheikhupura Road          farm address
CONTACT 0300 1234567              farm contact number
```

Farm lines may also start with `FARM NAME`, `PHONE`, `MOBILE`, `NUMBER`, `LOCATION`, or in Urdu `فارم`, `پتہ`, `رابطہ`.
A message without farm lines keeps the farm already saved for that rate. The driver sees the farm on the pickup.

Several lines in one message are fine. A later message on the same day replaces the rate. The older `RATE 520`
still works and means broiler per kg, and the old `PIECE 350` now means layer. A broiler number above 3,000 with no unit is read as a per-maund rate.

### Customer order templates

```
ORDER BROILER 5 MAUND    saved as 200 kg
ORDER BROILER 5          the same: broiler without a unit is maund
ORDER BROILER 200 KG     still understood, shown as 5 maund
ORDER BREEDER 50 KG
ORDER LAYER 30           pieces
```

Several lines make one order. `KAL` or `TOMORROW` asks for delivery the next day. Case, extra words, commas
and Urdu keywords and digits (`آرڈر`, `برائلر`, `من`, `کل`, `۵۲۰`) are all accepted.

### Connecting WhatsApp (Meta Cloud API)

Everything is done on the **WhatsApp** page of the app (owner only). Nothing has to be typed on the server.

1. Create a Business app at https://developers.facebook.com/apps and add the WhatsApp product.
2. Copy three values from Meta into **Keys from Meta** on the WhatsApp page and press **Save and check**:

    | Value           | Where it comes from                                                                |
    | --------------- | ---------------------------------------------------------------------------------- |
    | Phone number ID | WhatsApp → API Setup                                                               |
    | Access token    | WhatsApp → API Setup, or a System user token that does not expire (enables replies) |
    | App secret      | App settings → Basic → App secret (turns on signature checking)                    |

    The keys are stored encrypted in the database and are never shown again. The page then shows the
    number Meta knows for these keys and the address Meta sends its messages to.

3. In WhatsApp → Configuration → Webhook, paste the **Callback URL** and **Verify token** shown on the page,
   then subscribe to **messages**. The verify token is made by the app the first time the page is opened.
   Meta needs a public HTTPS URL. For local testing run `composer tunnel` in a second terminal
   (ngrok, limited by `ngrok-whatsapp.yml` so only `/webhooks/whatsapp` is reachable); the
   WhatsApp page then shows the public callback URL to copy.

**Two sites on one Meta app** (the live site with the real number, the dev site with Meta's test number): a Meta
app has one webhook address. Set it to the live site. On the dev site save the test number's keys and press
**Send its messages to this site**: Meta then sends that one number's messages to the dev site. Each site only
reads messages written to its own number, so a test message never becomes a real order.

The older `.env` keys (`WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_APP_SECRET`, `WHATSAPP_ACCESS_TOKEN`,
`WHATSAPP_PHONE_NUMBER_ID`) still work; a value saved on the page wins over the one in `.env`.

### What WhatsApp costs

Nothing, for the way this app uses it (Meta's pricing, checked on 2 January 2027):

- Messages people send to the business are never charged.
- Replies inside the 24-hour window are free up to **1,000 a month for each number**. The app counts its replies
  and stops replying at 900 in a month (`WHATSAPP_MONTHLY_REPLY_LIMIT`, never above 1,000). Rates and orders are
  still saved; only the "saved" reply is skipped until the next month. The WhatsApp page shows the count.
- The app never sends template messages, which are the paid kind.
- Do not add a payment card to the WhatsApp account in Meta. Without one Meta cannot bill: past the free replies
  it simply stops delivering them.

Without Meta set up you can still try every template with the **Send a test message** box on the WhatsApp page.

Replies ("rate saved", "order received") are sent inside WhatsApp's 24-hour reply window, so they need no
approved message template. Messages the business starts on its own (reminders, notifications) do need
templates approved by Meta and are not sent by this app.

## API and webhooks

- **REST API** for the mobile app and other systems: `/api/v1`, token sign-in (Laravel Sanctum).
  Full reference with examples: [docs/API.md](docs/API.md).
- **Outgoing webhooks**: add an address on the Webhooks page and the app POSTs signed JSON to it when a rate is
  received, an order is created, pickups or orders reach a driver's app, orders are assigned, a vehicle is
  assigned, poultry is collected, a delivery completes / is partial / fails, a payment is collected, or
  stock is returned. Failed deliveries are retried and listed with a "Try again" button.
  Details and signature check: [docs/API.md](docs/API.md#13-webhooks-events-sent-by-the-app).

## How the numbers work

- **Customer balance** = opening balance + everything delivered − everything paid. A negative balance is an advance.
- **A payment** pays the delivery it was collected for (if one is chosen), then the opening balance, then the
  oldest unpaid deliveries; anything left over is kept as an advance. One collection can cover several
  deliveries, and one delivery can be paid in several collections.
- **Bill for a delivery** = delivered quantity × selling rate (not the ordered quantity).
- **Vendor balance** = opening balance + everything bought − everything paid.
- **Stock** sits in the warehouse or on a vehicle. Collecting puts it on the vehicle, delivering takes it off,
  returning moves it to the warehouse. Whatever a driver neither delivered nor returned shows on the Warehouse
  page as "still out with drivers" until it is returned or written off as a loss.
- **Estimated profit** (reports) = sold quantity × (average selling rate − average buying rate of the period).
  It is an estimate: it does not include transport, wages or other costs.

## Tests

```bash
php artisan test        # tests only
composer test           # code style + static analysis + tests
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

## Email in local development

`MAIL_MAILER=log`, so emails (password resets) are written to `storage/logs/laravel.log` instead of being
sent. Set real SMTP credentials in `.env` to send them.
