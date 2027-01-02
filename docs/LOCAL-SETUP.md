# The local copy (working without internet)

The **live system** is the one on the internet. The **local copy** is the same system on one Windows
computer in the office. It needs no internet: vendor rates, orders, the purchase plan, trips, pickups,
deliveries, sales on the way, payments, expenses and closing the day are all done from the office screens.
The drivers' phone app is not used with the local copy.

While it runs, the local copy saves the work into a **backup folder**, one folder for each day. When the
internet is back, that folder is imported into the live system.

```
AbbasiBackup\               <- the main folder
    READ-ME.txt
    2027-01-02\             <- one folder for each day
        manifest.json       <- what is inside, and how many rows
        orders.json
        order_items.json
        daily_rates.json
        purchase_plans.json
        trips.json
        payments.json
        expenses.json
        ...                 <- one file for each kind of data used that day
        deleted.json        <- what was deleted that day
    2027-01-03\
    2027-01-04\
```

A day folder holds everything that was added or changed on that day, and everything those rows need
(the customer of an order, the vendor of a rate, the driver of a trip). So one day folder can be imported
alone, and the main folder can be imported as a whole.

---

## 1. Before you start: the live system

Do this once, while there is internet.

1. Update the live system to this version (it must have the page **Setup → Backup & import**).
2. Log in to the live system as the owner.
3. Open **Setup → Backup & import**.
4. Under **Save a backup** choose **Everything**, then press **Download as one zip file**.
5. Keep the zip file. It holds all the data of the live system. You need it in step 3.

## 2. Install on the Windows computer

This needs internet, one time only.

1. Install **Laravel Herd** for Windows (free): <https://herd.laravel.com/windows>.
   It gives the computer PHP and Composer. Open Herd once after installing, then close it.
2. Put the project on the computer, for example in `C:\Abbasi\abbasipoultrysupply`:
    - with Git: `git clone -b local-setup git@github.com:Arslan-Ikhlaq-AI/AbbasiPoultrySupply.git abbasipoultrysupply`
    - or without Git: on GitHub choose the branch **local-setup**, press **Code → Download ZIP**, and unpack it.
3. Unpack the zip file from step 1 (right click → **Extract All**). You get a folder with date folders inside.

## 3. First setup

1. Open the project folder, then the folder `local`.
2. Double click **setup.bat**. A black window opens.
3. Wait while it downloads the parts it needs (a few minutes, the first time only).
4. It asks for **the backup folder**. Drag the unpacked folder from step 2 into the black window and
   press Enter. It imports the data of the live system, day by day.
   (Pressing Enter with nothing gives an empty system; it then asks for a name, email and password of the owner.)
5. When it says **Ready**, close the window.

## 4. Every day

1. Double click **local\start.bat**. The browser opens <http://localhost:8000>.
2. Log in with the same email and password as on the live system.
3. Work as usual. The header shows **Local copy**, so you always know which system you are in.
4. **Keep the black window open** while you work. Closing it stops the system.

Tip: right click `start.bat` → **Send to → Desktop (create shortcut)**.

What the local copy does by itself while the window is open:

- every 15 minutes it saves the new work into the backup folder (the folder of today, and of any older
  day that was changed);
- each time it starts, it also keeps a full copy of the database file (`storage\app\backups`, 14 days).

To save at once: **Setup → Backup & import → Save in the backup folder now**, or double click
`local\backup-now.bat`.

The backup folder is `AbbasiBackup`, beside the project folder (`C:\Abbasi\AbbasiBackup` in the example).
To use another place, for example a USB drive, open the file `.env` in the project folder with Notepad and
set `BACKUP_FOLDER=D:\AbbasiBackup`, then start again.

## 5. When the internet is back: import into the live system

1. On the local copy press **Save in the backup folder now** once, so the last work is in the folder.
2. Open the live system in the browser of the same computer and log in as the owner.
3. Open **Setup → Backup & import**.
4. Under **Import a backup** press **Choose the backup folder** and choose the main folder
   `AbbasiBackup` (all days), or the folder of one day. The browser asks if it may read the folder: allow it.
5. The days are listed, oldest first. Untick a day you do not want.
6. Press **Import**. Each day shows what was added and what was changed.

Good to know:

- A day can be imported again and again. Nothing is added twice.
- If one day fails, nothing of that day is saved and the import stops there. Fix it, then import again.
- If the same row was changed on both systems, the newer change is kept.
- Importing does not send WhatsApp messages and does not notify the drivers' phones.
- Not copied: the WhatsApp connection and messages, the website keys, the phone logins of the drivers.

## 6. Going offline again later

If work was done on the live system in the meantime, bring it to the local copy first:

1. On the live system: **Backup & import → Everything** (or **Chosen days**) **→ Download as one zip file**.
2. Unpack it on the Windows computer.
3. Double click `local\import.bat`, drag the unpacked folder into the window, press Enter.

## 7. Updating the local copy

The live system and the local copy must be the same version, or the import is refused
("made by a newer version").

With internet: double click `local\update.bat`. (Without Git: first copy the new project files over the
old folder, then run it.)

## Keep in mind

- **Use one system at a time.** While the office works on the local copy, do not also enter the same days
  on the live system, or the same order could be entered twice.
- **Keep the backup folder private.** It holds the customers, the money and the (scrambled) passwords of the staff.
- **Copy the backup folder to a USB drive** from time to time. If the computer breaks, that folder is the work.
- Opening a map or a WhatsApp chat needs internet. Everything else works without it.

## For the developer

| What | Where |
| --- | --- |
| Local mode | `.env`: `LOCAL_COPY=true`, `DB_CONNECTION=sqlite` (template: `local/env.local`) |
| Backup folder | `BACKUP_FOLDER` (default: `AbbasiBackup` beside the project), every `BACKUP_EVERY_MINUTES` |
| Commands | `php artisan local:setup`, `backup:days [--from= --to= --all --folder=]`, `backup:import <folder> [--from= --to=]` |
| Which tables, and how rows are matched | `app/Services/Backup/BackupTables.php` |
| Writing / reading | `app/Services/Backup/BackupExporter.php`, `BackupImporter.php`, `BackupFolder.php` |
| Page | `app/Http/Controllers/BackupController.php`, `resources/js/pages/backup/index.tsx` |

Every backed-up table has a `uuid` column. A row has the same `uuid` on the live system and on the local
copy, while its number (`id`) may differ. In the files, links to other rows are written as the `uuid` of
that row. On import a row is found by `uuid`, else by its natural key (phone, plate number, plan date…),
else it is added. A new table must be added to `BackupTables::TABLES` or to `NOT_BACKED_UP`; a test fails
if it is in neither.
