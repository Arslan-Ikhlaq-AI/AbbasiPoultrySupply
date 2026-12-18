import type { PoultryType } from '@/lib/poultry';

/** form: the vendor filled in their own rate form link. */
export type RateSource = 'manual' | 'whatsapp' | 'form';

/** A farm we buy from directly, or a broker (middleman). */
export type VendorKind = 'vendor' | 'broker';

export type VendorSummary = {
    id: number;
    name: string;
    kind: VendorKind;
    contact_person: string | null;
    phone: string; // digits with country code, e.g. 923001234567
    phone_display: string; // e.g. +92 300 1234567
    location: string | null;
};

export type VendorTodayRate = {
    poultry_type: PoultryType;
    /** Rs per kg, or per piece for layer. */
    rate: number;
};

export type Vendor = VendorSummary & {
    notes: string | null;
    is_active: boolean;
    /** What we already owed before the app was used. */
    opening_balance: number;
    /** What WE owe the vendor now (negative = we paid in advance). */
    balance: number;
    rates_count: number;
    /** The vendor's own rate form, to send them on WhatsApp. */
    form_url: string;
    latest_rate: {
        rate: number;
        date: string;
        source: RateSource;
        poultry_type: PoultryType;
    } | null;
    /** What the vendor quoted today, per poultry type. */
    today_rates: VendorTodayRate[];
};

export type { VendorOption } from '@/types/app';

export type RatesSummary = {
    lowest: number | null;
    highest: number | null;
    average: number | null;
    /** Rates received for the chosen poultry type. */
    reported: number;
    /** How many of them are ticked "buy from this vendor". */
    selected: number;
    active_vendors: number;
};

export type WhatsAppMessageStatus =
    | 'saved'
    | 'unknown_vendor'
    | 'inactive_vendor'
    | 'invalid_format'
    | 'unsupported';

export type WhatsAppMessage = {
    id: number;
    received_at: string;
    from_phone: string;
    from_display: string;
    contact_name: string | null;
    vendor: { id: number; name: string } | null;
    body: string | null;
    source: 'webhook' | 'test';
    status: WhatsAppMessageStatus;
    error: string | null;
    rate: { rate: number; date: string; quantity: number | null } | null;
};
