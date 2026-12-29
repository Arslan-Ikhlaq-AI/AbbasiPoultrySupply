import type { LucideIcon } from 'lucide-react';
import { Banknote, Landmark, Smartphone } from 'lucide-react';

/** App\Enums\MoneyAccount */
export type AccountKey = 'cash' | 'easypaisa' | 'jazzcash' | 'online' | 'bank';

type AccountAmounts = {
    before: number;
    received: number;
    paid_vendors: number;
    expenses: number;
    /** paid_vendors + expenses */
    paid: number;
    moved_in: number;
    moved_out: number;
    /** What a person changed by typing in the real balance. */
    corrected: number;
    balance: number;
};

export type AccountRow = AccountAmounts & {
    account: AccountKey;
    label: string;
};

/** App\Services\MoneyService::accounts */
export type Accounts = {
    rows: AccountRow[];
    totals: AccountAmounts;
    /** Moved between two accounts, added up. */
    moves: {
        from: AccountKey;
        from_label: string;
        to: AccountKey;
        to_label: string;
        amount: number;
    }[];
    /** Cheques and transfers waiting to clear: in no account yet. */
    waiting: number;
};

export const accountIcon: Record<AccountKey, LucideIcon> = {
    cash: Banknote,
    easypaisa: Smartphone,
    jazzcash: Smartphone,
    online: Smartphone,
    bank: Landmark,
};
