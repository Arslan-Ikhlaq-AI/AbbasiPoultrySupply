<?php

namespace App\Models\Concerns;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Support\Str;

/**
 * A vendor or customer's own form link, opened without logging in (see the
 * "form links" routes). The secret part is the form_token column.
 *
 * @mixin Model
 */
trait HasFormLink
{
    public static function bootHasFormLink(): void
    {
        static::creating(function (Model $model): void {
            $model->form_token ??= Str::random(32);
        });
    }

    public function initializeHasFormLink(): void
    {
        // The token is a secret: never sent along with the record in JSON.
        $this->makeHidden('form_token');
    }

    /** The name of the route that shows the form. */
    abstract protected function formRoute(): string;

    public function formUrl(): string
    {
        if ($this->form_token === null) {
            $this->resetFormLink();
        }

        return route($this->formRoute(), $this->form_token);
    }

    /** A new link: the old one stops working at once. */
    public function resetFormLink(): void
    {
        $this->forceFill(['form_token' => Str::random(32)])->save();
    }
}
