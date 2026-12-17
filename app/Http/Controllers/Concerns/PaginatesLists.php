<?php

namespace App\Http\Controllers\Concerns;

use Illuminate\Contracts\Pagination\LengthAwarePaginator;

trait PaginatesLists
{
    /**
     * What the Pager under a long list needs.
     *
     * @param  LengthAwarePaginator<int, mixed>  $page
     * @return array{meta: array{current_page: int, last_page: int, per_page: int, total: int, from: int|null, to: int|null}, links: array{prev: string|null, next: string|null}}
     */
    protected function pageMeta(LengthAwarePaginator $page): array
    {
        return [
            'meta' => [
                'current_page' => $page->currentPage(),
                'last_page' => $page->lastPage(),
                'per_page' => $page->perPage(),
                'total' => $page->total(),
                'from' => $page->firstItem(),
                'to' => $page->lastItem(),
            ],
            'links' => [
                'prev' => $page->previousPageUrl(),
                'next' => $page->nextPageUrl(),
            ],
        ];
    }
}
