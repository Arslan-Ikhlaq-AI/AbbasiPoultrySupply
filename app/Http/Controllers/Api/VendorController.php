<?php

namespace App\Http\Controllers\Api;

use App\Enums\PaymentMethod;
use App\Exceptions\BusinessRuleException;
use App\Http\Controllers\Controller;
use App\Http\Requests\VendorRequest;
use App\Http\Resources\PurchaseResource;
use App\Http\Resources\VendorResource;
use App\Models\Vendor;
use App\Models\VendorPayment;
use App\Services\PurchaseService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\AnonymousResourceCollection;
use Illuminate\Validation\Rule;

class VendorController extends Controller
{
    public function index(Request $request): AnonymousResourceCollection
    {
        return VendorResource::collection(
            Vendor::query()
                ->withBalance()
                ->when($request->boolean('active'), fn ($q) => $q->where('is_active', true))
                ->when($request->query('kind'), fn ($q, $kind) => $q->where('kind', $kind))
                ->orderBy('name')
                ->get(),
        );
    }

    public function store(VendorRequest $request): JsonResponse
    {
        return (new VendorResource(Vendor::create($request->validated())))->response()->setStatusCode(201);
    }

    public function show(Vendor $vendor): VendorResource
    {
        return new VendorResource($vendor->loadSum('purchases', 'amount')->loadSum('payments', 'amount'));
    }

    public function update(VendorRequest $request, Vendor $vendor): VendorResource
    {
        $vendor->update($request->validated());

        return new VendorResource($vendor);
    }

    public function destroy(Vendor $vendor): JsonResponse
    {
        if ($vendor->purchases()->exists() || $vendor->payments()->exists()) {
            throw new BusinessRuleException('This vendor has purchases, so it cannot be deleted. Mark it inactive instead.');
        }

        $vendor->delete();

        return response()->json(null, 204);
    }

    /** What we bought from this vendor and what we paid them. */
    public function ledger(Request $request, Vendor $vendor): JsonResponse
    {
        return response()->json(['data' => [
            'balance' => $vendor->balance(),
            'purchases' => PurchaseResource::collection($vendor->purchases()->latest('purchase_date')->limit(100)->get())->resolve($request),
            'payments' => $vendor->payments()->latest('paid_on')->limit(100)->get()->map(fn (VendorPayment $payment) => [
                'id' => $payment->id,
                'amount' => (float) $payment->amount,
                'paid_on' => $payment->paid_on,
                'method' => $payment->method->value,
                'note' => $payment->note,
            ]),
        ]]);
    }

    public function pay(Request $request, Vendor $vendor, PurchaseService $purchases): JsonResponse
    {
        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0', 'max:999999999'],
            'paid_on' => ['nullable', 'date_format:Y-m-d', 'before_or_equal:today'],
            'method' => ['nullable', Rule::enum(PaymentMethod::class)],
            'note' => ['nullable', 'string', 'max:500'],
        ]);

        $payment = $purchases->payVendor(
            $vendor,
            (float) $data['amount'],
            $data['paid_on'] ?? today()->toDateString(),
            PaymentMethod::tryFrom((string) ($data['method'] ?? '')) ?? PaymentMethod::Cash,
            $data['note'] ?? null,
            $request->user(),
        );

        return response()->json(['data' => [
            'id' => $payment->id,
            'amount' => (float) $payment->amount,
            'paid_on' => $payment->paid_on,
            'balance' => $vendor->balance(),
        ]], 201);
    }
}
