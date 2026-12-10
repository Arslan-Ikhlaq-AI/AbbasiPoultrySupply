import { ClipboardCheck, PackageMinus } from 'lucide-react';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { CountDialog, LossDialog } from '@/components/warehouse/stock-dialogs';
import { t } from '@/lib/i18n';
import type { PoultryType } from '@/lib/poultry';
import type { Trip } from '@/types/app';

/**
 * "Update stock" from a report: write off birds that died or went missing,
 * or set the warehouse total to what was really counted. The page reloads
 * with the new figures.
 */
export function UpdateStockButtons({
    trips,
    balances,
}: {
    /** Today's drivers, in case the loss was on a vehicle. */
    trips: Trip[];
    /** What the app says is in the warehouse now, per type. */
    balances: Record<PoultryType, number>;
}) {
    const [open, setOpen] = useState<'loss' | 'count' | null>(null);
    const close = (next: boolean) => !next && setOpen(null);

    return (
        <>
            <Button
                variant="outline"
                onClick={() => setOpen('loss')}
                className="h-11 rounded-xl bg-card font-semibold"
            >
                <PackageMinus className="text-status-critical-text" />
                {t('Record a loss')}
            </Button>
            <Button
                onClick={() => setOpen('count')}
                className="h-11 rounded-xl font-bold shadow-md shadow-primary/20"
            >
                <ClipboardCheck />
                {t('Update stock total')}
            </Button>

            <LossDialog
                open={open === 'loss'}
                onOpenChange={close}
                trips={trips}
            />
            <CountDialog
                open={open === 'count'}
                onOpenChange={close}
                balances={balances}
            />
        </>
    );
}
