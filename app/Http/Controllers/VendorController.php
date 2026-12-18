<?php

namespace App\Http\Controllers;

use App\Enums\PaymentMethod;
use App\Http\Requests\VendorRequest;
use App\Models\DailyRate;
use App\Models\Vendor;
use App\Services\PurchaseService;
use Illuminate\Http\RedirectResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Inertia\Inertia;
use Inertia\Response;

class VendorController extends Controller
{
    public function index(): Response
    {
        $vendors = Vendor::query()
            ->with('latestRate')
            ->withCount('rates')
            ->withBalance()
            ->orderByDesc('is_active')
            ->orderBy('name')
            ->get();

        // What each vendor quoted today, per poultry type.
        $today = DailyRate::query()
            ->where('rate_date', today()->toDateString())
            ->get()
            ->groupBy('vendor_id');

        return Inertia::render('vendors/index', [
            'vendors' => $vendors->map(fn (Vendor $vendor) => [
                'id' => $vendor->id,
                'name' => $vendor->name,
                'kind' => $vendor->kind,
                'contact_person' => $vendor->contact_person,
                'phone' => $vendor->phone,
                'phone_display' => $vendor->phoneDisplay(),
                'location' => $vendor->location,
                'notes' => $vendor->notes,
                'is_active' => $vendor->is_active,
                'opening_balance' => (float) $vendor->opening_balance,
                // What we owe this vendor.
                'balance' => $vendor->balance(),
                'rates_count' => $vendor->rates_count,
                // The vendor's own rate form, to send on WhatsApp.
                'form_url' => $vendor->formUrl(),
                'latest_rate' => $vendor->latestRate ? [
                    'rate' => (float) $vendor->latestRate->rate,
                    'date' => $vendor->latestRate->rate_date,
                    'source' => $vendor->latestRate->source->value,
                    'poultry_type' => $vendor->latestRate->poultry_type->value,
                ] : null,
                'today_rates' => ($today->get($vendor->id) ?? collect())->map(fn (DailyRate $rate) => [
                    'poultry_type' => $rate->poultry_type->value,
                    'rate' => (float) $rate->rate,
                ])->values(),
            ]),
            'today' => today()->toDateString(),
            'totalPayable' => round($vendors->sum(fn (Vendor $v) => max(0, $v->balance())), 2),
        ]);
    }

    /** The full-page form for a new vendor. */
    public function create(): Response
    {
        return Inertia::render('vendors/form', [
            'vendor' => null,
        ]);
    }

    /** The same form, filled in with this vendor's details. */
    public function edit(Vendor $vendor): Response
    {
        $vendor->loadCount('rates')
            ->loadSum('purchases', 'amount')
            ->loadSum('payments', 'amount');

        return Inertia::render('vendors/form', [
            'vendor' => [
                'id' => $vendor->id,
                'name' => $vendor->name,
                'kind' => $vendor->kind,
                'contact_person' => $vendor->contact_person,
                'phone' => $vendor->phone,
                'phone_display' => $vendor->phoneDisplay(),
                'location' => $vendor->location,
                'notes' => $vendor->notes,
                'is_active' => $vendor->is_active,
                'opening_balance' => (float) $vendor->opening_balance,
                // What we owe this vendor.
                'balance' => $vendor->balance(),
                'rates_count' => $vendor->rates_count,
            ],
        ]);
    }

    public function store(VendorRequest $request): RedirectResponse
    {
        $vendor = Vendor::create($request->validated());

        $this->toast(__(':name added.', ['name' => $vendor->name]));

        return to_route('vendors.index');
    }

    public function update(VendorRequest $request, Vendor $vendor): RedirectResponse
    {
        $vendor->update($request->validated());

        $this->toast(__(':name updated.', ['name' => $vendor->name]));

        return to_route('vendors.index');
    }

    public function destroy(Vendor $vendor): RedirectResponse
    {
        if ($vendor->purchases()->exists() || $vendor->payments()->exists()) {
            $this->toast(__(':name has purchases, so it cannot be deleted. Mark it inactive instead.', ['name' => $vendor->name]), 'error');

            return to_route('vendors.index');
        }

        $vendor->delete();

        $this->toast(__(':name deleted.', ['name' => $vendor->name]));

        return to_route('vendors.index');
    }

    /** Make a new rate form link for the vendor: the old one stops working. */
    public function resetFormLink(Vendor $vendor): RedirectResponse
    {
        $vendor->resetFormLink();

        $this->toast(__('New rate link made for :name. The old link no longer works.', ['name' => $vendor->name]));

        return back();
    }

    /** Record money paid to a vendor. */
    public function pay(Request $request, Vendor $vendor, PurchaseService $purchases): RedirectResponse
    {
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0', 'max:999999999'],
            'paid_on' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
            'method' => ['nullable', Rule::enum(PaymentMethod::class)],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        $purchases->payVendor(
            $vendor,
            (float) $data['amount'],
            $data['paid_on'] ?? today()->toDateString(),
            PaymentMethod::tryFrom((string) ($data['method'] ?? '')) ?? PaymentMethod::Cash,
            $data['note'] ?? null,
            $request->user(),
        );

        $this->toast(__('Payment to :name saved.', ['name' => $vendor->name]));

        return to_route('vendors.index');
    }
}
