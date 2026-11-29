export type RateSource = 'manual' | 'whatsapp';

export type VendorSummary = {
    id: number;
    name: string;
    contact_person: string | null;
    phone: string; // digits with country code, e.g. 923001234567
    phone_display: string; // e.g. +92 300 1234567
    location: string | null;
};

export type Vendor = VendorSummary & {
    notes: string | null;
    is_active: boolean;
    rates_count: number;
    latest_rate: { rate: number; date: string; source: RateSource } | null;
};

export type VendorOption = { id: number; name: string };

export type DailyRate = {
    id: number;
    rate: number;
    previous_rate: number | null;
    quantity: number | null;
    note: string | null;
    source: RateSource;
    updated_at: string | null;
    vendor: VendorSummary;
};

export type RatesSummary = {
    lowest: number | null;
    highest: number | null;
    average: number | null;
    reported: number;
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
