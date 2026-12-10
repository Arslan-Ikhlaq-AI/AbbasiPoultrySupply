<?php

namespace App\Http\Controllers;

use Illuminate\Database\Eloquent\Model;
use Inertia\Inertia;

abstract class Controller
{
    /**
     * The one record with this id, or a 404.
     *
     * @template TModel of Model
     *
     * @param  class-string<TModel>  $model
     * @return TModel
     */
    protected function one(string $model, mixed $id): Model
    {
        return $model::query()->whereKey($id)->firstOrFail();
    }

    /**
     * The record with this id, or null when no id was given.
     *
     * @template TModel of Model
     *
     * @param  class-string<TModel>  $model
     * @return TModel|null
     */
    protected function maybe(string $model, mixed $id): ?Model
    {
        return $id === null || $id === '' ? null : $model::query()->whereKey($id)->first();
    }

    /** Show a short message on the next page ("Order saved."). */
    protected function toast(string $message, string $type = 'success'): void
    {
        Inertia::flash('toast', ['type' => $type, 'message' => $message]);
    }
}
