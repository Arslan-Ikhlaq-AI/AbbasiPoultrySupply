import { Download, Printer } from 'lucide-react';
import { DateNav, Page } from '@/components/app';
import { PaymentsSheet } from '@/components/reports/payments-sheet';
import type { PaymentsData } from '@/components/reports/payments-sheet';
import { PORTRAIT_CSS, PRINT_CSS } from '@/components/reports/print-css';
import { PrintHeading } from '@/components/settlements/settlement-ui';
import { Button } from '@/components/ui/button';
import { t } from '@/lib/i18n';
import { payments as paymentsRoute, paymentsPdf } from '@/routes/reports';
import type { DateNavProps } from '@/types/app';

/** The money of one day: see PaymentsSheet. */
export default function PaymentsReport({
    report,
    ...nav
}: DateNavProps & { report: PaymentsData }) {
    return (
        <Page
            eyebrow={t('Reports')}
            title={t('Payments report')}
            description={t(
                'What came in from customers on the day, whichever day the delivery was, what was spent and what the vendors were paid.',
            )}
            actions={
                <div className="flex flex-wrap gap-2 print:hidden">
                    <Button asChild className="h-11 rounded-xl font-semibold">
                        <a
                            href={paymentsPdf.url({
                                query: { date: nav.date },
                            })}
                            download
                        >
                            <Download />
                            {t('Download PDF')}
                        </a>
                    </Button>
                    <Button
                        variant="outline"
                        onClick={() => window.print()}
                        className="h-11 rounded-xl font-semibold"
                    >
                        <Printer />
                        {t('Print')}
                    </Button>
                </div>
            }
        >
            <style>{PRINT_CSS + PORTRAIT_CSS}</style>
            <PrintHeading title={t('Payments')} date={nav.date} />

            <div className="print:hidden">
                <DateNav
                    {...nav}
                    allowFuture={false}
                    href={(date) => paymentsRoute.url({ query: { date } })}
                />
            </div>

            <PaymentsSheet report={report} date={nav.date} today={nav.today} />
        </Page>
    );
}
