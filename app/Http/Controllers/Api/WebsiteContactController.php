<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\WebsiteContactRequest;
use App\Models\ContactRequest;
use Illuminate\Http\JsonResponse;

/** Messages from the contact form on the public website. The office reads them on the Website messages page. */
class WebsiteContactController extends Controller
{
    /** The same message from the same number within this many minutes is a repeat. */
    private const DUPLICATE_MINUTES = 10;

    /** POST /website/contact-requests */
    public function store(WebsiteContactRequest $request): JsonResponse
    {
        $data = [...$request->validated(), 'phone' => $request->phone()];

        $contact = ContactRequest::query()
            ->where('phone', $data['phone'])
            ->where('message', $data['message'])
            ->where('created_at', '>=', now()->subMinutes(self::DUPLICATE_MINUTES))
            ->first() ?? ContactRequest::create($data);

        return response()->json(['data' => ['id' => $contact->id]], $contact->wasRecentlyCreated ? 201 : 200);
    }
}
