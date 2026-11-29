<?php

namespace App\Http\Controllers;

use App\Http\Requests\VendorRequest;
use App\Models\Vendor;
use Illuminate\Http\RedirectResponse;
use Inertia\Inertia;
use Inertia\Response;

class VendorController extends Controller
{
    public function index(): Response
    {
        $vendors = Vendor::query()
            ->with('latestRate')
            ->withCount('rates')
            ->orderByDesc('is_active')
            ->orderBy('name')
            ->get()
            ->map(fn (Vendor $vendor) => [
                'id' => $vendor->id,
                'name' => $vendor->name,
                'contact_person' => $vendor->contact_person,
                'phone' => $vendor->phone,
                'phone_display' => $vendor->phoneDisplay(),
                'location' => $vendor->location,
                'notes' => $vendor->notes,
                'is_active' => $vendor->is_active,
                'rates_count' => $vendor->rates_count,
                'latest_rate' => $vendor->latestRate ? [
                    'rate' => (float) $vendor->latestRate->rate,
                    'date' => $vendor->latestRate->rate_date,
                    'source' => $vendor->latestRate->source->value,
                ] : null,
            ]);

        return Inertia::render('vendors/index', [
            'vendors' => $vendors,
            'today' => today()->toDateString(),
        ]);
    }

    public function store(VendorRequest $request): RedirectResponse
    {
        $vendor = Vendor::create($request->validated());

        Inertia::flash('toast', ['type' => 'success', 'message' => "{$vendor->name} added."]);

        return to_route('vendors.index');
    }

    public function update(VendorRequest $request, Vendor $vendor): RedirectResponse
    {
        $vendor->update($request->validated());

        Inertia::flash('toast', ['type' => 'success', 'message' => "{$vendor->name} updated."]);

        return to_route('vendors.index');
    }

    public function destroy(Vendor $vendor): RedirectResponse
    {
        $vendor->delete();

        Inertia::flash('toast', ['type' => 'success', 'message' => "{$vendor->name} deleted."]);

        return to_route('vendors.index');
    }
}
