<?php

namespace App\Http\Controllers;

use App\Models\ContactRequest;
use App\Models\Customer;
use App\Support\PhoneNumber;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Inertia\Inertia;
use Inertia\Response;

/** The Website messages page: what people wrote on the public website, and who still needs an answer. */
class ContactRequestController extends Controller
{
    /** How many finished messages are shown. Everything still waiting is always shown. */
    private const DONE_SHOWN = 100;

    public function index(): Response
    {
        $waiting = ContactRequest::query()->waiting()->latest('id')->get();
        $done = ContactRequest::query()->with('doneBy:id,name')->whereNotNull('done_at')->latest('done_at')->limit(self::DONE_SHOWN)->get();

        $customers = Customer::query()
            ->whereIn('phone', $waiting->concat($done)->pluck('phone')->unique())
            ->get(['id', 'name', 'phone'])
            ->keyBy('phone');

        $present = fn (ContactRequest $m) => [
            'id' => $m->id,
            'name' => $m->name,
            'phone' => $m->phone,
            'phone_display' => PhoneNumber::display($m->phone),
            'topic' => $m->topic->value,
            'topic_label' => $m->topic->label(),
            'message' => $m->message,
            'customer' => $customers->get($m->phone)?->only(['id', 'name']),
            'received_at' => $m->created_at?->toIso8601String(),
            'done_at' => $m->done_at?->toIso8601String(),
            'done_by' => $m->doneBy?->name,
        ];

        return Inertia::render('contact-requests/index', [
            'waiting' => $waiting->map($present),
            'done' => $done->map($present),
        ]);
    }

    /** Someone has answered it. */
    public function done(Request $request, ContactRequest $contactRequest): RedirectResponse
    {
        $contactRequest->update(['done_at' => now(), 'done_by' => $request->user()?->id]);

        $this->toast(__('Message marked as done.'));

        return to_route('contact-requests.index');
    }

    /** Pressed "Done" by mistake, or it needs another look. */
    public function reopen(ContactRequest $contactRequest): RedirectResponse
    {
        $contactRequest->update(['done_at' => null, 'done_by' => null]);

        $this->toast(__('The message is waiting again.'));

        return to_route('contact-requests.index');
    }
}
