# Abbasi Poultry Supply API

REST API for the mobile app and for other systems. Everything the web app can do is available here,
and both use the same code, so the numbers always agree.

- Base URL: `https://<your-domain>/api/v1`
- Format: JSON in, JSON out. Send `Accept: application/json` on every request.
- Dates are `YYYY-MM-DD`. Times are ISO 8601.
- Money is in rupees (numbers, no formatting).

## Contents

1. [Signing in](#1-signing-in)
2. [Units and quantities](#2-units-and-quantities)
3. [Errors](#3-errors)
4. [Driver app](#4-driver-app)
5. [Vendors and rates](#5-vendors-and-rates)
6. [Purchase planning](#6-purchase-planning)
7. [Customers](#7-customers)
8. [Orders](#8-orders) (with [orders](#orders-from-the-website) and [messages from the website](#messages-from-the-website))
9. [Drivers, vehicles and daily assignment](#9-drivers-vehicles-and-daily-assignment)
10. [Payments](#10-payments)
11. [Warehouse stock and bulk purchases](#11-warehouse-stock-and-bulk-purchases)
12. [Reports](#12-reports)
13. [Webhooks (events sent by the app)](#13-webhooks-events-sent-by-the-app)
14. [WhatsApp webhook (events received by the app)](#14-whatsapp-webhook-events-received-by-the-app)

---

## 1. Signing in

```http
POST /api/v1/login
{ "login": "driver@abbasipoultrysupply.com", "password": "...", "device_name": "Bilal's phone" }
```

`login` is an email address or a phone number (`0301 4440001`, `+92 301 4440001` and `923014440001` are the same).

```json
{
    "token": "3|Xk2...",
    "user": {
        "id": 4,
        "name": "Bilal Ahmed",
        "email": "driver@...",
        "phone": "923014440001",
        "role": "driver",
        "role_label": "Driver",
        "is_active": true,
        "driver_id": 1
    }
}
```

Send the token on every other request:

```
Authorization: Bearer 3|Xk2...
```

| Endpoint       | What it does       |
| -------------- | ------------------ |
| `GET /me`      | The signed-in user |
| `POST /logout` | Deletes this token |

Login is limited to 10 tries a minute; everything else to 240 requests a minute per user.

### Roles

| Role                  | May use                                                          |
| --------------------- | ---------------------------------------------------------------- |
| `admin` (owner)       | Everything                                                       |
| `manager`             | Everything except removing payments                              |
| `accountant` (Munshi) | Customers (read), daily collection, payments, reports, dashboard |
| `driver`              | Only `/driver/*`, and only their own tasks                       |

A request outside the role returns `403`. Switching a login off (Staff page) deletes its tokens.

## 2. Units and quantities

There are three poultry types. Quantities and rates are always **stored and returned** in the base unit:

| `poultry_type` | Stored in | Rates are per | You may send `unit`             |
| -------------- | --------- | ------------- | ------------------------------- |
| `broiler`      | kg        | kg            | `kg`, `maund` (1 maund = 40 kg) |
| `breeder`      | kg        | kg            | `kg`                            |
| `layer`        | pieces    | piece         | `piece`                         |

Wherever you send a `quantity` you may add `unit`; the server converts. `{"quantity": 5, "unit": "maund"}` is saved as
200 kg. **A broiler quantity without `unit` is read as kg**, so always send `"unit": "maund"` when you mean maund.
The business deals in broiler by the maund only: show `quantity / 40` maund and `rate * 40` per maund to people.
Rates may be sent per maund with `rate_unit: "maund"` where noted. A unit that does not fit the type
(maund for breeder, kg for layer) is a validation error.

### Broiler: 40 kg bought, 38 kg delivered

Broiler loses weight on the way to the customer. The standard is 2 kg per maund: a maund is **bought as 40 kg** and
**delivered as 38 kg**, and the customer pays for the full maund.

Not every customer gets 38. `broiler_kg_per_maund` on a customer (30 to 40, up to 2 decimals, 38 when never set) is the kg
they get for a maund. Every order item keeps its own copy in `kg_per_maund`: a new order takes it from the customer, and
you may send `items[].kg_per_maund` to `POST /orders` and `PUT /orders/{id}` to change it for that order only. Left out on
an update, the order keeps what it had. Changing the customer does not touch orders already made. Always work out the kg
of an order from the item's `kg_per_maund` (or read `delivery_weight`), never from a fixed 38.

- Every broiler `quantity` in this API counts 40 kg per maund, on orders and deliveries too. An order of 10 maund has
  `quantity: 400`, a full delivery of it has `delivered_quantity: 400`, and the bill is 400 x `rate`. Stock goes down
  by the same 400, so nothing is left on the vehicle and no loss has to be recorded.
- What the customer gets on the scale is in `delivery_weight` and `delivered_weight` of every order item
  (`quantity * kg_per_maund / 40` for broiler, the same number for breeder and layer). Show these as the kg of an order:
  `10 maund (380 kg)`. A pickup or stock figure stays `10 maund (400 kg)`.
- On orders and deliveries send `"unit": "maund"`. A broiler quantity sent in kg there is also counted at 40 per
  maund (send 400 for 10 maund), not as the weight on the customer's scale.
- A customer who writes kg on WhatsApp means weight in the hand: `ORDER BROILER 190 KG` is 5 maund
  (for a customer who gets 38 kg a maund; their own kg per maund is used).

**A bill typed by hand.** `POST /orders/{id}/deliver` and `POST /driver/orders/{id}/deliver` take `"manual_bill": true, "bill_amount": 50000`: the
customer owes that amount, whatever the rate and weight say. `"manual_bill": false` puts the order back to the rate;
leave it out to keep what was set. Orders show it in `manual_amount` (`null` = by the rate) and what the rates give in
`rate_amount`. A driver can type it only while delivering; afterwards only the office can change it.

**The rate at the door.** An item in the same call may carry `rate` (per kg / piece, before the discount). Leave it out to
keep the order's rate. A change is written in the activity log.

**Delivering by the scale.** In `POST /driver/orders/{id}/deliver` (and `POST /orders/{id}/deliver`) an item may carry
`delivered_weight` instead of `delivered_quantity`: the kg on the customer's scale. The bill follows what was handed
over, less or more than the order.

```jsonc
// The order was 1 maund (38 kg); the vehicle had only 30 kg.
{ "items": [{ "id": 44, "delivered_weight": 30, "nothing_left": true }] }
```

`nothing_left: true` says the vehicle had no more of that type. What the trip still shows of it (8 kg here) is saved
as a loss with a reason that starts with `Weight loss`, at once, and the vehicle is empty. Leave it out when the rest
is still on the vehicle. To save another loss, add `"lost_weight": 6` (kg on the scale): exactly that is lost and the rest
stays on the vehicle. It works the same when the customer got as much as they ordered or more: 3 maund (114 kg) on the
vehicle, the last customer ordered 1 and took all 100 kg on the scale, so `"delivered_weight": 100, "nothing_left": true`
saves 14 kg as weight loss. A driver cannot lose more than is left after the delivery (`422`).
When an earlier customer got extra (8 maund ordered, 7.5 left because 0.5 went to another stop) and all 7.5 are given,
nothing is left, so nothing is lost: do not ask for `nothing_left` then. What stays is weighed when the trip ends. In `POST /driver/trips/{id}/end` an item may carry
`weight` (kg on the scale as it came off) instead of `quantity`; what is missing is saved as weight loss as well.

In `vehicle_stock.types[]`, `standard_loss` is the kg between what was collected or loaded (40 a maund of broiler) and
what customers get for it (38, or their own `kg_per_maund` for what was delivered to them), and `lost_weight` is `lost`
as kg on the scale. Their sum is the weight loss of the trip. `delivered_weight` and `to_deliver_weight` are `delivered`
and `to_deliver` on the customers' scales, and so is `weight` in `steps[].changes[]`.

## 3. Errors

| Status | Meaning                                             | Body                                                                            |
| ------ | --------------------------------------------------- | ------------------------------------------------------------------------------- |
| `401`  | No token or a bad one                               | `{"message": "Unauthenticated."}`                                               |
| `403`  | Your role may not do this, or the task is not yours | `{"message": "..."}`                                                            |
| `404`  | No such record                                      | `{"message": "..."}`                                                            |
| `422`  | A field is wrong                                    | `{"message": "...", "errors": {"items.0.quantity": ["..."]}}`                   |
| `422`  | A business rule says no                             | `{"message": "Choose a driver for order #12 before sending it."}` (no `errors`) |
| `429`  | Too many requests                                   |                                                                                 |

Business-rule messages are written for the end user and can be shown as they are.

---

## 4. Driver app

**Giving is sending.** There is no separate "send" step: work is in the driver's app as soon as it is given
to the driver and is ready.

- A **pickup** is ready when it has a driver (trip) and a rate.
- An **order** is ready when it has a driver (trip) and is not waiting for a check (`needs_confirmation`).

`sent_at` on a pickup or an order is the time it reached the driver's app; `null` means the driver does not
see it yet. Everything is limited to the driver's own vehicle for the day.

`deliveries` come in route order, numbered by `stop_number` (1, 2, 3...). The driver works on one stop at a
time: the others have `locked: true`, and starting, delivering or failing a locked order answers `422` with a
message naming the stop that comes first. Once a stop is delivered or failed, the next one is unlocked. Only
the office can change the order (`PUT /trips/{id}/route`).

### `GET /driver/tasks?date=2026-12-03`

`date` defaults to today.

```json
{
    "data": {
        "date": "2026-12-03",
        "trip": {
            "id": 7,
            "date": "2026-12-03",
            "delivery_date": "2026-12-03",
            "created_date": "2026-12-02",
            "status": "dispatched",
            "label": "Bilal Ahmed · LEA-1234",
            "driver": {
                "id": 1,
                "name": "Bilal Ahmed",
                "phone": "923014440001",
                "phone_display": "+92 301 4440001"
            },
            "vehicle": {
                "id": 1,
                "name": "Shehzore 1",
                "plate_number": "LEA-1234",
                "capacity_kg": 2500
            }
        },
        "pickups": [
            {
                "id": 12,
                "poultry_type": "broiler",
                "unit": "kg",
                "quantity": 300,
                "rate": 508,
                "estimated_amount": 152400,
                "status": "pending",
                "collected_quantity": null,
                "collected_at": null,
                "note": null,
                "farm": {
                    "name": "Al-Noor Farm",
                    "address": "Kot Abdul Malik, Sheikhupura Road",
                    "phone": "923001234567",
                    "phone_display": "+92 300 1234567"
                },
                "vendor": {
                    "id": 2,
                    "name": "Green Valley Farms",
                    "kind": "vendor",
                    "contact_person": "Imran Haider",
                    "phone": "923001110002",
                    "phone_display": "+92 300 1110002",
                    "location": "Sheikhupura"
                }
            }
        ],
        "deliveries": [
            {
                "id": 31,
                "number": "#31",
                "delivery_date": "2026-12-03",
                "status": "pending",
                "status_label": "Pending",
                "note": "Before 11am",
                "stop_number": 1,
                "locked": false,
                "sent_at": "2026-12-03T07:55:00+05:00",
                "estimated_amount": 83200,
                "total_amount": 0,
                "paid_amount": 0,
                "outstanding": 0,
                "payment_status": null,
                "customer": {
                    "id": 3,
                    "name": "Grill House",
                    "phone": "923214440003",
                    "phone_display": "+92 321 4440003",
                    "address": "Commercial Area, Street 3",
                    "area": "DHA Phase 5"
                },
                "items": [
                    {
                        "id": 44,
                        "poultry_type": "broiler",
                        "unit": "kg",
                        "quantity": 120,
                        "delivery_weight": 114,
                        "rate": 560,
                        "delivered_quantity": null,
                        "delivered_weight": null,
                        "amount": 0
                    },
                    {
                        "id": 45,
                        "poultry_type": "layer",
                        "unit": "piece",
                        "quantity": 40,
                        "delivery_weight": 40,
                        "rate": 400,
                        "delivered_quantity": null,
                        "delivered_weight": null,
                        "amount": 0
                    }
                ]
            }
        ],
        "vehicle_stock": {
            "types": [
                {
                    "poultry_type": "broiler",
                    "unit": "kg",
                    "collected": 400,
                    "loaded": 100,
                    "taken_over": 0,
                    "delivered": 10,
                    "returned": 0,
                    "lost": 0,
                    "handed_over": 0,
                    "on_vehicle": 490,
                    "to_collect": 0,
                    "to_deliver": 120
                }
            ],
            "steps": [
                {
                    "id": "order-30",
                    "kind": "delivered",
                    "name": "Karachi Foods",
                    "order_id": 30,
                    "at": "2026-12-03T09:40:00+05:00",
                    "changes": [{ "poultry_type": "broiler", "quantity": -10 }],
                    "left": [{ "poultry_type": "broiler", "quantity": 490 }]
                }
            ]
        },
        "summary": {
            "pickups_total": 1,
            "pickups_done": 0,
            "deliveries_total": 1,
            "deliveries_done": 0,
            "cash_collected": 0
        }
    }
}
```

`trips` (left out above) has every trip that is open for the driver, the earliest first; each has its own `trip`, `pickups`,
`deliveries`, `vehicle_stock` and `summary`. The first one is repeated at the top level for older versions of the app.

What a trip shows depends on its two dates (and only work that is ready, with `sent_at` set, shows at all):

- **Pickups** show on the trip's `created_date` and on its `delivery_date`. On a day in between, only the pickups planned
  for that very day show.
- **Deliveries** show on the `delivery_date` only. Before it, `deliveries` is empty and `deliveries_later` is
  `{"date": "2026-12-04", "count": 6}`; on the day itself it is `null`.

So a trip made today that delivers tomorrow is on the app today, with its vendors to collect. A trip that was ended is never
on the list, whatever its dates. A trip with several drivers is a separate trip for each: a driver gets only their own work.

With no open trip, `trip` and `vehicle_stock` are `null` and the lists are empty; `trip_ended` is then `true` when that is
because the day's trip was ended.

`vehicle_stock` is what is on the vehicle right now:

- `types` always has broiler, breeder and layer. What came on is `collected` (from vendors), `loaded` (from the warehouse)
  and `taken_over` (from the last driver, or from another vehicle); what went off is `delivered`, `returned`, `lost` and `handed_over`. `on_vehicle`
  is the difference. It is negative when more was delivered than was collected or loaded. `to_collect` and `to_deliver` are
  the work still on the list.
- `steps` is everything that changed it, first to last, with what was `left` after each. An order is one step, whatever it has
  in it. `kind`: `collected`, `loaded`, `taken_over`, `delivered`, `returned`, `loss`, `handed_over`.

When drivers share a vehicle on the delivery day (shifts), what the drivers before this one left on it counts as
`taken_over` straight away, as a step with that driver's `name` and no `at`. It moves onto this driver's trip by itself
the first time they collect, start or deliver an order, mark one not delivered, bring stock back, unload or end the trip;
the office does not have to hand it over. `next_driver` is the name of the driver who has the vehicle after this one that
day, or `null`. Ending a trip that has a `next_driver` leaves what is on the vehicle for them, so it does not have to be
unloaded first.

Order `status` values: `needs_confirmation`, `pending`, `collected` (collected from vendor), `in_transit`,
`delivered`, `partially_delivered`, `failed`, `cancelled`.

**Split orders.** One customer's order can come with several drivers. Each part is an order of its own, with its own bill and
loss. `deliveries[].split` is `null`, or:

- `part`, `parts`, and `others`: the other parts with their `number`, `driver`, `status` and `items`.
- `gives`: how much of this order is for another driver who was short at this customer (`driver`, `poultry_type`, `quantity`,
  and `given` once it is delivered). It is not the loss of the driver who gives it.
- `covered`: what was short on this order and another driver brings or gave. The loss stays with this trip.
- `rest`: what was short and nobody brings yet.

When a driver delivers less than the order and the vehicle had no more (`nothing_left`, or nothing left by the numbers), the
missing quantity is added by itself to another part of the same order that is still open.

**From vehicle to vehicle.** Each trip has `transfers`: birds to take from another vehicle on the road (`to.trip_id` is this
trip) or to give to one (`from.trip_id` is this trip), with `status` (`pending`, `done`), `quantity`, `moved_quantity` and the
`order` they are for. `summary.transfers_to_give` counts the ones another driver still has to take: until then the trip
cannot end.

### Updates the driver sends

| Endpoint                            | Body                                                                          | Result                                                                                                                                                                   |
| ----------------------------------- | ----------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `POST /driver/pickups/{id}/collect` | `{"poultry_type": "broiler", "quantity": 298, "unit": "kg", "note": null}`    | Pickup becomes `collected`; the purchase is recorded; the stock is on the vehicle. When all the driver's pickups are collected, their waiting orders become `collected`. |
| `POST /driver/pickups/{id}/guarantee` | `{"poultry_type": "layer", "delivered": 90, "warehouse": 5, "died": 5, "given_back": 0}` (each with an optional `_unit`) | Finishes a pickup taken [on guarantee](#on-guarantee). |
| `POST /driver/transfers/{id}/receive` | `{"poultry_type": "broiler", "quantity": 4, "unit": "maund"}`, or `weight` in kg on the scale | The birds move from the other vehicle to this one. Only the driver who takes them sends it; no more than the other vehicle has. |
| `POST /driver/orders/{id}/start`    | none                                                                          | Order becomes `in_transit`                                                                                                                                               |
| `POST /driver/orders/{id}/deliver`  | see below                                                                     | Order becomes `delivered` or `partially_delivered`                                                                                                                       |
| `POST /driver/orders/{id}/fail`     | `{"reason": "Shop was closed"}`                                               | Order becomes `failed`                                                                                                                                                   |
| `POST /driver/returns`              | `{"trip_id": 7, "poultry_type": "breeder", "quantity": 35, "note": "Unsold"}` | Unsold stock moves from the vehicle to the warehouse                                                                                                                     |
| `POST /driver/trips/{id}/end`       | none, or `{"items": [{"poultry_type": "broiler", "quantity": 2, "unit": "maund"}]}` | The trip ends in one step and leaves the app. Refused while a pickup or delivery is not finished. See "Ending a trip" below.                                             |
| `POST /driver/trips/{id}/unload`    | `{"items": [{"poultry_type": "broiler", "quantity": 2, "unit": "maund"}]}`    | Not needed any more: ending the trip empties the vehicle. Kept for older versions of the app.                                                                            |

`trip_id` on a return may be left out: it is then the driver's first open trip. A return cannot be more than is on the vehicle. Broiler can be sent as `weight` instead of `quantity`: the kg on the scale as it came off the vehicle (38 kg is one maund).

Delivering, unloading and ending are refused (`422`) before the trip's delivery date.

**Selling on the way**

| Endpoint | Body | Result |
| --- | --- | --- |
| `GET /driver/trips/{id}/customers` | none | `customers`: the regular customers in route order, with their `discounts` (Rs per kg / piece), `kg_per_maund`, `order_today` (`mine`, `elsewhere`, `delivered` or `null`) and `open_order_id` (their order on this trip still to deliver: change that one). `rates`: the day's rates per kg / piece. |
| `POST /driver/orders` | see below | The order is made on this trip and is delivered at once (`201`) |
| `PUT /driver/orders/{id}` | `{"items": [{"id": 44, "poultry_type": "breeder", "quantity": 50}, {"poultry_type": "layer", "quantity": 10}]}` | The customer wants more, less or another type. The list replaces the order's lines; a line with its `id` keeps its rate and discount, a line left out is removed. A bill typed by hand goes back to the rate. |

```json
{
    "trip_id": 7,
    "client_ref": "k3j9-8f2a61",
    "customer": { "name": "Roadside Hotel", "phone": "0300 7654321" },
    "items": [{ "poultry_type": "breeder", "quantity": 40, "unit": "kg", "rate": 450 }],
    "amount_collected": 10000,
    "method": "cash"
}
```

- Send `customer_id` for a regular customer, or `customer` for somebody new, who is saved with `is_random: true`. A random
  customer is known by the number the next time; the number of a regular customer is refused (`422`).
- `client_ref` is made up by the phone, once per sale. Sent again with the same one, the sale is not saved twice.
- `rate` may be left out (the day's rate) and `bill_amount` is a bill typed by hand. No more can be sold than is on the vehicle.

**Ending a trip**

One call ends the trip, and an ended trip never has stock on it:

- What is still on the vehicle goes back to the warehouse. `items` says how much of each type really came off; what is
  missing is saved as a loss. Without `items` everything that should be on the vehicle came back.
- What was delivered beyond what was on the vehicle (birds taken from the warehouse without a load being typed) is
  taken from the warehouse stock.
- When another driver has the vehicle next that day (`next_driver`), what is left stays on it for them instead.

**Deliver**

```json
{
    "items": [
        { "id": 44, "delivered_quantity": 118.5 },
        { "id": 45, "delivered_quantity": 40 }
    ],
    "amount_collected": 50000,
    "method": "cash",
    "note": null,
    "partial": null
}
```

- Leave `items` out to deliver exactly what was ordered.
- A driver cannot deliver more than is on the vehicle (`on_vehicle` in `vehicle_stock.types[]`). More answers `422`, and
  nothing is saved: `Only 1 maund (38 kg) of Broiler is left in the vehicle. You cannot deliver 2 maund (76 kg).` The office
  (`POST /orders/{id}/deliver`) has no such limit.
- `amount_collected` is the money taken on the spot (0 if the customer pays later). `method`: `cash`, `easypaisa`, `jazzcash`, `bank`, `cheque` (`online`, the old "JazzCash / Easypaisa", is still accepted from old apps).
- `partial`: leave `null` and the server decides. Weighed birds within 5% of the ordered weight count as a full delivery; pieces must match exactly. Send `true`/`false` to decide yourself.
- The bill is delivered quantity x rate. The response is the order with `total_amount`, `paid_amount`, `outstanding` and `payment_status` (`unpaid`, `partial`, `paid`).

Every update is saved straight to the same database the web app reads, and fires the matching webhook
(section 13), so the office sees it at once.

---

## 5. Vendors and rates

| Endpoint                                                           | Notes                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /vendors?active=1&kind=broker`                                | Each vendor has `balance`: what we owe them                                                                                                                                                                                                                  |
| `POST /vendors`                                                    | `name`, `phone` (required), `kind` (`vendor`\|`broker`), `contact_person`, `location`, `notes`, `opening_balance`, `is_active`                                                                                                                               |
| `GET /vendors/{id}` · `PUT /vendors/{id}` · `DELETE /vendors/{id}` | A vendor with purchases cannot be deleted; mark it inactive                                                                                                                                                                                                  |
| `GET /vendors/{id}/ledger`                                         | Balance, purchases and payments                                                                                                                                                                                                                              |
| `POST /vendors/{id}/payments`                                      | `amount`, `paid_on`, `method`, `note`: money we paid the vendor                                                                                                                                                                                              |
| `GET /rates?date=&type=&vendor_id=`                                | Rates for a day, cheapest first                                                                                                                                                                                                                              |
| `GET /rates/compare?date=`                                         | Per poultry type: lowest, highest, average and every vendor's rate                                                                                                                                                                                           |
| `GET /rates/history?vendor_id=&type=&days=30`                      | Rate history                                                                                                                                                                                                                                                 |
| `POST /rates`                                                      | `vendor_id`, `rate_date`, `poultry_type`, `rate`, `rate_unit` (`maund` allowed for broiler), `quantity` (available), `note`, `farm_name`, `farm_address`, `farm_phone` (where to collect). Saving again for the same vendor, day and type replaces the rate. |
| `POST /rates/{id}/select`                                          | `{"selected": true}`: "we buy from this vendor today"                                                                                                                                                                                                        |
| `DELETE /rates/{id}`                                               |                                                                                                                                                                                                                                                              |

```json
// POST /rates  {"vendor_id": 2, "rate_date": "2026-12-03", "poultry_type": "broiler", "rate": 20800, "rate_unit": "maund"}
{
    "data": {
        "id": 91,
        "date": "2026-12-03",
        "poultry_type": "broiler",
        "unit": "kg",
        "rate": 520,
        "rate_per_maund": 20800,
        "quantity": null,
        "note": null,
        "farm": {
            "name": "Al-Noor Farm",
            "address": "Sheikhupura Road",
            "phone": "923001234567",
            "phone_display": "+92 300 1234567"
        },
        "source": "manual",
        "is_selected": false,
        "vendor": { "id": 2, "name": "Green Valley Farms", "...": "..." }
    }
}
```

`farm` is where the vendor or broker sends us for the birds, or `null`. Leave all three `farm_*` fields out to keep
the farm already saved; send them empty to clear it. A pickup added to the purchase plan copies the farm from the
vendor's rate for that day and type, and pending pickups follow when the rate's farm changes, so the driver's
`GET /driver/tasks` always has `pickups[].farm`.

## 6. Purchase planning

A plan is addressed by its date. It is created the first time you touch it.

| Endpoint                                 | Notes                                                                                                              |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| `GET /purchase-plans/{date}`             | The plan with its pickups (`items`)                                                                                |
| `POST /purchase-plans/{date}/items`      | `vendor_id`, `poultry_type`, `quantity`, `unit`, `rate` (empty = the vendor's rate for the day), `trip_id`, `note` |
| `PUT /purchase-plan-items/{id}`          | `poultry_type`, `quantity`, `unit`, `rate`, `note`, `trip_id`                                                      |
| `DELETE /purchase-plan-items/{id}`       | Only while it is still pending                                                                                     |
| `POST /purchase-plan-items/{id}/assign`  | `{"trip_id": 7}`, `{"driver_id": 3}` (see [Giving work](#giving-work)) or `{"trip_id": null}` to take it back      |
| `POST /purchase-plans/{date}/confirm`    | Not needed any more (see below). Still answers: needs at least one pickup, each with a rate                        |
| `POST /purchase-plans/{date}/send`       | Not needed any more (see below). Still answers: sends what is ready, and refuses if a pickup has no driver or rate |
| `POST /purchase-plans/{date}/reopen`     | Back to draft. Pickups already with the drivers stay with them                                                     |
| `POST /purchase-plan-items/{id}/collect` | `poultry_type`, `quantity`, `unit`: same as the driver's "collect", for the office                                 |
| `POST /purchase-plan-items/{id}/guarantee` | `poultry_type`, `delivered`, `warehouse`, `died`, `given_back` (each with an optional `_unit`), `amount`: finish a pickup taken on guarantee (see below) |
| `POST /purchase-plan-items/{id}/undo`    | Undo a collection entered by mistake                                                                               |

Splitting a purchase is just several items of the same type: 300 kg from one vendor and 200 kg from another.

**Giving is sending.** A pickup goes to the driver's app by itself as soon as it has a driver (`trip_id` or
`driver_id`) and a `rate`; its `sent_at` is then set. The first pickup that goes out also marks the plan
`confirmed`. So `confirm` and `send` are no longer needed. They are kept so older clients keep working.

### On guarantee

A vendor can give weak or ill birds "on guarantee": sell them, and pay only for what was delivered or kept. Send
`"on_guarantee": true` when adding or changing a pickup, or when collecting it (left out = as it was planned).

- Once collected, the birds are on the vehicle as usual, but the vendor is owed nothing: `payable_quantity` is 0
  and `guarantee` is `{"finished": false, "delivered": 90, "warehouse": 0, "died": 0, "given_back": 10, "left": 10,
  "open_orders": 0, "agreed_amount": null}`. The quantities are a suggestion from what the trip shows (kg or pieces).
  `left` is what somebody has to place; `given_back` repeats it for older app versions.
- `POST .../guarantee` finishes it. The vendor is then owed for `delivered` + `warehouse`, at the pickup's rate
  (`payable_quantity`, `payable_amount`). `delivered` left out = all that is left. Together the quantities cannot be
  more than was collected. Send it again to correct the figures. It can be done before or after the trip ends.
- `amount` (office only) is what was agreed with the vendor instead: `null` = calculated, left out = as it was.
- `warehouse` moves the birds into the warehouse (`returned`). Unloaded there already: nothing moves. Written off when
  the trip ended: an `adjustment` puts them back.
- `GET /driver/tasks` lists them per trip in `guarantees`, for the last driver of the vehicle, also those the drivers
  before collected. Each of these drivers may finish them.
- Birds given back show as the stock movement `vendor_return`; dead ones as `loss`. Birds that are off the stock
  already (written off when the trip ended, or dead at the customer) are not taken off a second time.

## 7. Customers

| Endpoint                                                                 | Notes                                                                                                                    |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| `GET /customers?search=&owing=1`                                         | `balance` is what the customer owes (negative = paid in advance)                                                         |
| `POST /customers`                                                        | `name`, `phone` (required), `contact_person`, `address`, `area`, `notes`, `opening_balance`, `credit_limit`, `is_active`, `usual_driver_id` (a new order goes to that driver's trip of the day by itself) |
| `GET /customers/{id}` · `PUT /customers/{id}` · `DELETE /customers/{id}` | A customer with orders or payments cannot be deleted                                                                     |
| `GET /customers/{id}/orders`                                             | Order history (paginated)                                                                                                |
| `GET /customers/{id}/payments`                                           | Payment history (paginated)                                                                                              |

`route_position` (also accepted when creating or updating a customer) is the customer's place on the usual
delivery route: 1 = visited first. The customers from there on move down one place; `null` takes the customer
off the route, and leaving it out keeps the place.

| Endpoint              | Notes                                                                                                                                                   |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /delivery-route` | `stops` (customers in route order) and `waiting` (active customers without a place)                                                                     |
| `PUT /delivery-route` | `{"customer_ids": [12, 4, 9], "removed_ids": [7]}`: the whole route, first stop first, and who is taken off it. Trips already made keep their own route |

`is_random: true` marks somebody who bought from a driver on the way. Send `is_random: false` to make them a regular customer.

`needs_review: true` marks a customer created automatically from a WhatsApp or website order; saving the customer clears it.

## 8. Orders

| Endpoint                                                                         | Notes                                                                                                                                |
| -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /orders?date=&from=&to=&status=&customer_id=&trip_id=&unpaid=1&per_page=50` | Paginated                                                                                                                            |
| `POST /orders`                                                                   | See below                                                                                                                            |
| `GET /orders/{id}` · `PUT /orders/{id}`                                          | Only orders not yet delivered can be changed                                                                                         |
| `POST /orders/{id}/confirm`                                                      | A WhatsApp or website order needing a check becomes `pending`                                                                        |
| `POST /orders/{id}/cancel` · `/start` · `/deliver` · `/fail` · `/reopen`         | Same bodies as the driver endpoints. `reopen` puts a finished order back to `pending` (not allowed once money was collected for it). |
| `POST /orders/{id}/dead`                                                         | Birds the customer found dead after the delivery come off the bill. See "Dead birds" below.                                          |
| `POST /orders/assign`                                                            | `{"order_ids": [31, 32], "trip_id": 7}` or `driver_id` (see [Giving work](#giving-work)); neither takes them back                    |
| `POST /orders/send`                                                              | Not needed any more: `assign` already puts the orders in the driver's app. Still answers, for older clients.                        |
| `GET /selling-rates?date=` · `POST /selling-rates`                               | The rate we sell at: `rate_date`, `poultry_type`, `rate`. New orders without a rate use it.                                          |

```json
// POST /orders
{
    "customer_id": 3,
    "delivery_date": "2026-12-03",
    "note": "Before 11am",
    "items": [
        { "poultry_type": "broiler", "quantity": 3, "unit": "maund" },
        { "poultry_type": "layer", "quantity": 40, "rate": 400 }
    ]
}
```

`estimated_amount` is ordered quantity x rate. `total_amount` is what was actually delivered x rate, and is 0 until delivery.

**Dead birds.** After a delivery the customer may call: some birds were dead. They do not pay for those.

```
POST /orders/{id}/dead
{
    "items": [{ "id": 44, "dead_quantity": 9.5, "dead_amount": 5000 }],
    "note": "Called at 4 pm"
}
```

- `dead_quantity` is what the customer says: kg on their scale (broiler and breeder), pieces for layer. It cannot be more
  than was delivered. Sending it again replaces the earlier number; `0` puts the bill back.
- `dead_amount` is optional: the money to take off, typed by hand. Exactly that comes off, whatever the rate says; it
  cannot be more than the bill of that item, and needs a `dead_quantity`. Leave it out to use the rate. Each item gives
  it back as `manual_dead_amount` (`null` = by the rate).
- The bill (`total_amount`) comes down by the dead quantity at the rate the customer pays. The order shows it as
  `dead_amount`, with `dead_note` and `dead_reported_at`; each item has `dead_quantity` (as stored) and `dead_weight`
  (as the customer weighed it). Stock does not move.
- Not paid yet: the customer simply owes less. Already paid: the money above the new bill becomes the customer's
  credit. It pays their old balance and older unpaid deliveries first, and the rest comes off their next delivery by
  itself. What the driver took at the door does not change.
- Only for a `delivered` or `partially_delivered` order. Owner, manager and accountant may do it.

### Orders from the website

The public website sends its orders here from its own server. It does not sign in as a user: the bearer token is
`WEBSITE_API_KEY` from this app's `.env`, which is `OFFICE_API_KEY` in the website's. While the key is empty, every
request gets `401`.

```json
// POST /website/orders     Authorization: Bearer <WEBSITE_API_KEY>
{
    "phone": "0300 1234567",
    "delivery_date": "2026-12-20",
    "items": [
        { "poultry_type": "broiler", "quantity": 5, "unit": "maund" },
        { "poultry_type": "layer", "quantity": 30, "unit": "piece" }
    ]
}

// 201
{ "data": { "id": 31, "number": "#31", "delivery_date": "2026-12-20" } }
```

- The customer is found by phone number. An unknown number becomes a new customer with `needs_review: true`.
- The order always starts as `needs_confirmation`, because anyone can type any number on a public page. Rates and
  discounts are the office's own.
- `delivery_date` is today or up to 90 days ahead, and each type may appear once.
- The same order sent again within 10 minutes creates nothing new and answers `200` with the first one.

### Messages from the website

The website's contact form sends here, with the same key as the orders. The office reads the messages on the
**Website messages** page and marks each one done.

```json
// POST /website/contact-requests     Authorization: Bearer <WEBSITE_API_KEY>
{
    "name": "Bilal Khan",
    "phone": "0300 1234567",
    "topic": "wholesale",
    "message": "What is the broiler rate today?"
}

// 201
{ "data": { "id": 12 } }
```

`topic` is `wholesale`, `shop` or `other`. The same message from the same number again within 10 minutes creates nothing
new and answers `200`.

## 9. Drivers, vehicles and daily assignment

| Endpoint                                              | Notes                                                                                                                                                                                                   |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET/POST /drivers`, `GET/PUT/DELETE /drivers/{id}`   | `name`, `phone`, `license_number`, `notes`, `is_active`. (Driver logins are created on the web Drivers & vehicles page.)                                                                                |
| `GET/POST /vehicles`, `GET/PUT/DELETE /vehicles/{id}` | `name`, `plate_number`, `capacity_kg`, `notes`, `is_active`                                                                                                                                             |
| `GET /trips?date=`                                    | The trips delivering on a day. One row per driver; rows with the same `trip_number` are one trip (one vehicle), `shift` is the driver's turn                                                            |
| `POST /trips`                                         | `trip_date` (delivery date), `created_date` (default today), `vehicle_id`, `driver_id` or `driver_ids` (in the order they take the vehicle), `note`. A driver has one trip per delivery date            |
| `GET /trips/{id}`                                     | The trip with its `pickups` and `orders`                                                                                                                                                                |
| `PUT /trips/{id}` · `DELETE /trips/{id}`              | Both dates are shared by all drivers of the trip; the delivery date can change only while it has no work or stock. Deleting hands its tasks back; not allowed once something was collected or delivered |
| `POST /trips/{id}/assign`                             | `{"order_ids": [...], "pickup_ids": [...]}`                                                                                                                                                             |
| `PUT /trips/{id}/route`                               | `{"order_ids": [...]}`: every order still to deliver, first stop first. For this trip only. New orders start in the usual route's order                                                                 |
| `POST /trips/{id}/end` · `POST /trips/{id}/reopen`    | End a trip in one step, as the driver does (optional `items`). Refused while a pickup or delivery is open, unless `"take_back": true`: the open work then leaves the trip and can be given again. Reopen puts the trip back |
| `POST /trips/{id}/unload`                             | Not needed any more: ending the trip empties the vehicle. Kept for older clients                                                                                                                        |
| `POST /trips/{id}/send`                               | Not needed any more: work given to a trip is in the driver's app at once. Still answers, for older clients. `waiting_pickups` = pickups still without a rate                                            |

### Giving work

Orders and pickups are given to a trip (`trip_id`) or to a driver (`driver_id`). With `driver_id` they go on the trip that
driver has for the day. If there is none, send `vehicle_id` (and `created_date`, default today) as well and the trip is made;
without it the answer is `422` with an error on `vehicle_id`.

Orders fit only on a trip with the same delivery date. Pickups fit on a trip when the day they are planned for is from its
created date up to its delivery date.

## 10. Payments

| Endpoint                                             | Notes                                                                                           |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `GET /payments/outstanding`                          | Customers who owe money, in delivery route order, each with unpaid `deliveries` and `opening_outstanding` |
| `POST /payments`                                     | `customer_id`, `amount`, `order_id` (optional), `paid_on` (default today), `method`, `note`     |
| `GET /payments?date=&from=&to=&customer_id=&source=` | `source`: `delivery` (taken by the driver) or `collection` (collected later by the accountant)  |
| `DELETE /payments/{id}`                              | Owner only. The amount goes back on the delivery.                                               |

One collection can pay off several deliveries. The money is used in this order: the delivery named by
`order_id` (if any), unpaid deliveries from before `paid_on` (oldest first), the customer's opening balance, the
deliveries of `paid_on` itself, and anything left is kept as an advance. Each part is its own payment row; all rows of one collection share a `receipt`.

```json
// POST /payments  {"customer_id": 1, "amount": 30000}      (the customer owed 50,000)
{
    "receipt": "R261203-7QK2MX",
    "amount": 30000,
    "customer_balance": 20000,
    "data": [
        {
            "id": 18,
            "receipt": "R261203-7QK2MX",
            "amount": 30000,
            "paid_on": "2026-12-03",
            "method": "cash",
            "source": "collection",
            "kind": "delivery",
            "balance_before": 50000,
            "balance_after": 20000,
            "order": {
                "id": 27,
                "number": "#27",
                "delivery_date": "2026-12-02"
            }
        }
    ]
}
```

`balance_before` / `balance_after` are what was owed on that delivery (or opening balance) before and after the payment.

### The accountant's daily collection: `GET /collections?date=2026-12-09`

Day 1 the drivers deliver and take what customers pay at the door. Day 2 the accountant opens day 1
(`date` defaults to yesterday) and collects the rest. The answer has:

- `delivered`: each customer delivered to on `date`, customers who still owe anything first. Each has
  `orders` (that day's deliveries with `items`, `driver`, `total`, `paid_driver`, `paid_office`, `waiting`,
  `outstanding`), `day.status` (`paid_to_driver`, `closed`, `partial`, `unpaid`), `earlier` (their other
  deliveries not fully paid, oldest first), `opening_outstanding` and `balance` (everything owed now).
- `others`: every other customer who still owes, in delivery route order, with `earlier`, `opening_outstanding`
  and `last_delivery`.
- `drivers.rows`: money each driver took at the door on `date`, and `handed_over` once the driver
  settlement for that day is settled (`null` before).
- `totals`: `sales`, `paid_driver`, `day_outstanding`, `earlier_outstanding`, `others_outstanding`,
  `all_outstanding`, `collected_today`, …

To collect towards the total, `POST /payments` without an `order_id`; to pay one delivery first, send its
`order_id`. Paid in full, the delivery is closed
(`outstanding` 0); part paid, it stays in the list with what is left until it is paid.

## 11. Warehouse stock and bulk purchases

Stock is in one of two places: in the `warehouse`, or on a `vehicle` (out with a driver).

| Event                         | Effect                                           |
| ----------------------------- | ------------------------------------------------ |
| Driver collects from a vendor | vehicle +                                        |
| Bulk purchase                 | warehouse +                                      |
| Delivery to a customer        | vehicle - (an order with no driver: warehouse -) |
| Unsold stock returned         | vehicle -, warehouse +                           |
| Loss, or a manual correction  | wherever it happened                             |

| Endpoint                                       | Notes                                                                                                                                             |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /stock`                                   | Per type: `warehouse`, `vehicle`, `unit_cost`, `value`                                                                                            |
| `GET /stock/movements?type=&from=&to=`         | Every change, with who and why                                                                                                                    |
| `POST /stock/returns`                          | `poultry_type`, `quantity`, `unit` (or `weight`: kg off a vehicle, 38 to the maund), `trip_id` (optional), `note`                                                                                  |
| `POST /stock/losses`                           | `poultry_type`, `quantity`, `unit` (or `weight`: kg off a vehicle, 38 to the maund), `reason` (required), `trip_id` (optional)                                                                     |
| `POST /stock/adjustments`                      | `poultry_type`, `counted`, `unit` (optional; warehouse kg are 40 to the maund), `reason`: sets the warehouse balance to the counted quantity. The user and the reason are recorded. |
| `GET /bulk-purchases` · `POST /bulk-purchases` | Buy straight into the warehouse: `vendor_id`, `purchase_date`, `poultry_type`, `quantity`, `unit`, `rate`, `rate_unit`, `note`                    |
| `DELETE /bulk-purchases/{id}`                  | Removes the purchase and its stock                                                                                                                |

## 12. Reports

All take `?from=YYYY-MM-DD&to=YYYY-MM-DD` (both default to today), so a day, a week or a month all work.

| Endpoint                             | Notes                                                                                                                                                                       |
| ------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /dashboard`                     | Everything on the web "Today" screen                                                                                                                                        |
| `GET /reports/delivery-settlement`   | Report 1: one row per delivery in the period, with `total_amount`, `collected_at_delivery`, `outstanding_at_delivery`, `outstanding_now`, status, driver and vehicle        |
| `GET /reports/collection-settlement` | Report 2: one row per payment the cashier collected in the period for earlier deliveries, with `delivery_date`, `balance_before`, `amount`, `balance_after`, `collected_by` |
| `GET /reports/summary`               | Purchases, sales, collections, estimated profit, per-type totals, a per-day series, and where things stand now (customers owe, we owe vendors, stock value)                 |

The two settlement reports are kept apart on purpose: the first is the value of what was delivered in the
period; the second is money received in the period for deliveries made before.

---

## 13. Webhooks (events sent by the app)

Add an address on the web app's **Webhooks** page (owner only). When something happens, the app sends a
`POST` with a JSON body to every active address subscribed to that event.

```http
POST https://your-server.example.com/hooks
Content-Type: application/json
User-Agent: AbbasiPoultry-Webhooks/1.0
X-Abbasi-Event: delivery.completed
X-Abbasi-Delivery: 5f0c6d0e-7f0a-4c3e-9a51-0d7f4a1c2b3d
X-Abbasi-Signature: sha256=3b1f...

{
  "id": "5f0c6d0e-7f0a-4c3e-9a51-0d7f4a1c2b3d",
  "event": "delivery.completed",
  "created_at": "2026-12-03T10:42:11+05:00",
  "data": { "order": { "id": 31, "status": "delivered", "...": "..." }, "amount_collected": 50000 }
}
```

### Checking the signature

`X-Abbasi-Signature` is `sha256=` followed by the HMAC-SHA256 of the **raw request body**, keyed with the
address's secret (shown on the Webhooks page).

```php
$expected = 'sha256='.hash_hmac('sha256', file_get_contents('php://input'), $secret);
if (! hash_equals($expected, $_SERVER['HTTP_X_ABBASI_SIGNATURE'] ?? '')) { http_response_code(401); exit; }
```

```js
const expected =
    'sha256=' +
    crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
```

### Delivery and retries

- Answer with any `2xx` within 10 seconds.
- Anything else is tried again after 30 s, 2 min, 10 min and 30 min (5 attempts in all), then marked failed.
- `id` (also in `X-Abbasi-Delivery`) is the same on every retry: use it to ignore repeats.
- Every attempt is listed on the Webhooks page, with a "Try again" button.
- Retries need the queue worker (`php artisan queue:work`) and the scheduler to be running.

### Events

| Event                     | When                                               | `data`                                      |
| ------------------------- | -------------------------------------------------- | ------------------------------------------- |
| `rate.received`           | A vendor rate was saved (WhatsApp or by hand)      | `rate`                                      |
| `order.created`           | A customer order was created (WhatsApp or by hand) | `order`                                     |
| `purchase_plan.confirmed` | The day's first pickup went to a driver            | `plan`                                      |
| `purchase_plan.sent`      | Pickups reached a driver's app (each time)         | `plan`                                      |
| `orders.assigned`         | Orders were given to a driver                      | `trip`, `order_ids`                         |
| `orders.sent`             | Orders reached a driver's app (each time)          | `orders`                                    |
| `vehicle.assigned`        | A vehicle was given to a driver for a day          | `trip`                                      |
| `pickup.collected`        | Poultry was collected from a vendor                | `pickup`, `plan_date`, `amount`             |
| `delivery.started`        | The driver is on the way                           | `order`                                     |
| `delivery.completed`      | A delivery was completed                           | `order`, `amount_collected`                 |
| `delivery.partial`        | A partial delivery was completed                   | `order`, `amount_collected`                 |
| `delivery.failed`         | A delivery failed                                  | `order`                                     |
| `payment.collected`       | Money was received (driver or cashier)             | `receipt`, `amount`, `customer`, `payments` |
| `stock.returned`          | Stock was returned to the warehouse                | `movement`, `warehouse_balance`             |
| `webhook.test`            | "Send test" was pressed                            | `message`                                   |

The `order`, `plan`, `pickup`, `trip`, `rate` and `payments` objects have the same shape as in the API responses above.

A typical use: the mobile app's server subscribes to `purchase_plan.sent` and `orders.sent` and sends a push
notification to the driver, who then loads `GET /driver/tasks`.

## 14. WhatsApp webhook (events received by the app)

| Endpoint                  | Used for                                                                                        |
| ------------------------- | ----------------------------------------------------------------------------------------------- |
| `GET /webhooks/whatsapp`  | Meta's one-time verification (`hub.verify_token` must equal `WHATSAPP_VERIFY_TOKEN`)            |
| `POST /webhooks/whatsapp` | Incoming messages. With `WHATSAPP_APP_SECRET` set, the `X-Hub-Signature-256` header is checked. |

Who is writing decides what a message means: a vendor's saved number sends rates, a customer's saved number
sends an order, and an unknown number that says "order" becomes a new customer with an order waiting to be
checked. The same message delivered twice (same WhatsApp message id), or the same order text sent again within
10 minutes, creates nothing new. Anything unclear is kept on the WhatsApp page under "Needs your attention"
instead of being guessed.

**Vendor rate templates** (one per line; several lines in one message are fine)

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

**Customer order templates**

```
ORDER BROILER 5 MAUND    saved as 200 (40 per maund); the customer gets 190 kg
ORDER BROILER 5          the same: broiler without a unit is maund
ORDER BROILER 190 KG     still understood: kg is what the customer gets, so 5 maund
ORDER BREEDER 50 KG
ORDER LAYER 30           pieces
```

Add `KAL` or `TOMORROW` for delivery the next day. Urdu keywords and digits are understood.
