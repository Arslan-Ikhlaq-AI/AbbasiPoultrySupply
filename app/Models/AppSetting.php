<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Attributes\Hidden;
use Illuminate\Database\Eloquent\Model;

/**
 * One setting saved from a page of the app. The value is stored encrypted;
 * read and write it through a service (see WhatsAppSettings), not directly.
 *
 * @property string $key
 * @property string|null $value
 */
#[Fillable(['key', 'value'])]
#[Hidden(['value'])]
class AppSetting extends Model
{
    protected $primaryKey = 'key';

    protected $keyType = 'string';

    public $incrementing = false;
}
