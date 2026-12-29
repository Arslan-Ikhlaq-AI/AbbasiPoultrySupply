import { CalendarRange, Download, Printer } from 'lucide-react';
import { DateNav, Page } from '@/components/app';
import { DaySheet } from '@/components/reports/day-sheet';
import type { DaySheetData } from '@/components/reports/day-sheet';
import { PaymentsSheet } from '@/components/reports/payments-sheet';
import type { PaymentsData } from '@/components/reports/payments-sheet';
import { PORTRAIT_CSS, PRINT_CSS } from '@/components/reports/print-css';
import { PrintHeading } from '@/components/settlements/settlement-ui';
import { Button } from '@/components/ui/button';
import { t } from '@/lib/i18n';
import { fullDay, fullDayPdf } from '@/routes/reports';
import type { DateNavProps } from '@/types/app';

type Props = DateNavProps & { sheet: DaySheetData; report: PaymentsData };

/** No grey page below the report when backgrounds are printed. */
const WHITE_PAPER_CSS =
    '@media print { html, body, [data-slot="sidebar-wrapper"], [data-slot="sidebar-inset"] { background: #fff !important; } }';

/** Payments and summary: the day by day summary on top, the payments report of the same day below. */
export default function FullDayReport({ sheet, report, ...nav }: Props) {
    const { date } = nav;

    return (
        <Page
            eyebrow={t('Reports')}
            title={t('Payments and summary')}
            description={t(
                'The day by day summary on top and the payments of the same day below, in one report.',
            )}
            actions={
                <div className="flex flex-wrap gap-2 print:hidden">
                    <Button asChild className="h-11 rounded-xl font-semibold">
                        <a href={fullDayPdf.url({ query: { date } })} download>
                            <Download />
                            {t('Download PDF')}
                        </a>
                    </Button>
                    <Button
                        variant="outline"
                        asChild
                        className="h-11 rounded-xl bg-card font-semibold"
                    >
                        <a
                            href={fullDayPdf.url({ query: { date, month: 1 } })}
                            download
                        >
                            <CalendarRange />
                            {t('Whole month PDF')}
                        </a>
                    </Button>
                    <Button
                        variant="outline"
                        onClick={() => window.print()}
                        className="h-11 rounded-xl bg-card font-semibold"
                    >
                        <Printer />
                        {t('Print')}
                    </Button>
                </div>
            }
        >
            <style>{PRINT_CSS + PORTRAIT_CSS + WHITE_PAPER_CSS}</style>
            <PrintHeading title={t('Payments and summary')} date={date} />

            <div className="print:hidden">
                <DateNav
                    {...nav}
                    allowFuture={false}
                    href={(d) => fullDay.url({ query: { date: d } })}
                />
            </div>

            <DaySheet sheet={sheet} />

            <section className="mx-auto grid w-full max-w-5xl grid-cols-1 gap-4 print:mt-6 print:block print:space-y-3">
                <h2 className="text-xl font-bold print:break-after-avoid print:text-lg">
                    {t('Payments')}
                </h2>
                <PaymentsSheet report={report} date={date} today={nav.today} />
            </section>
        </Page>
    );
}

FullDayReport.layout = {
    breadcrumbs: [{ title: t('Payments and summary'), href: fullDay() }],
};
