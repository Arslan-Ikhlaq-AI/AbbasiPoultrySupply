import { usePage } from '@inertiajs/react';
import { HandCoins, Truck } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { pdf as driverPdf } from '@/routes/assignments';
import { pdf as munshiPdf } from '@/routes/collections';

/**
 * The two lists of a day to carry on paper when there is no internet: what
 * every driver collects and delivers, and what the Munshi has to collect.
 */
export function DayPdfs({
    date,
    className,
}: {
    date: string;
    className?: string;
}) {
    const { can } = usePage().props.auth;
    const look = 'h-11 flex-1 rounded-xl bg-card font-semibold sm:flex-none';

    return (
        <div className={cn('flex flex-wrap gap-2 print:hidden', className)}>
            {can.operations && (
                <Button asChild variant="outline" className={look}>
                    <a href={driverPdf.url({ query: { date } })} download>
                        <Truck />
                        {t('Driver PDF')}
                    </a>
                </Button>
            )}
            {can.payments && (
                <Button asChild variant="outline" className={look}>
                    <a href={munshiPdf.url({ query: { date } })} download>
                        <HandCoins />
                        {t('Munshi PDF')}
                    </a>
                </Button>
            )}
        </div>
    );
}
