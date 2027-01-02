<?php

namespace App\Models\Concerns;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

/**
 * Gives every new row a `uuid`: the one name that is the same on the live site
 * and on the local copy. The day backup and the import find rows by it (see
 * App\Services\Backup). The app itself never uses it.
 *
 * @mixin Model
 */
trait HasBackupId
{
    public static function bootHasBackupId(): void
    {
        static::creating(function (Model $model): void {
            if (empty($model->getAttribute('uuid'))) {
                $model->setAttribute('uuid', (string) Str::uuid());
            }
        });

        // A copy of a row is a new row: it gets its own.
        static::replicating(function (Model $model): void {
            $model->setAttribute('uuid', null);
        });
    }

    public function initializeHasBackupId(): void
    {
        // Not part of what pages and the API are given.
        $this->mergeHidden(['uuid']);
    }
}
