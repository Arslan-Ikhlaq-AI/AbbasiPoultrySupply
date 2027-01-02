<?php

/*
| Day by day backup, and the local (offline) copy of the system.
|
| The same code runs on the live site and on the office computer. On the office
| computer (LOCAL_COPY=true) the work of each day is saved by itself into the
| backup folder: one folder per day inside it. That folder is later imported on
| the live site (Backup & import).
*/

return [

    // true on the office computer that works without internet.
    'local' => (bool) env('LOCAL_COPY', false),

    // The main folder: it gets one folder per day (2027-01-02, 2027-01-03, ...).
    // Empty = "AbbasiBackup" beside the project folder.
    'folder' => env('BACKUP_FOLDER') ?: dirname(base_path()).DIRECTORY_SEPARATOR.'AbbasiBackup',

    // How often the local copy saves the day by itself, in minutes.
    'every_minutes' => max(1, (int) env('BACKUP_EVERY_MINUTES', 15)),

];
