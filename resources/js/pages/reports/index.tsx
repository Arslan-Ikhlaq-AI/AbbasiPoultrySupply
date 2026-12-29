import { Link } from '@inertiajs/react';
import {
    ChevronDown,
    Download,
    FileSpreadsheet,
    Printer,
    UserRound,
    UserSearch,
} from 'lucide-react';
import { useState } from 'react';
import { EmptyState, TypeBadge } from '@/components/app';
import {
    CustomerFilters,
    isNarrowed,
    reportQuery,
} from '@/components/reports/customer-filters';
import { CustomerReportView } from '@/components/reports/customer-report';
import { CustomerStatement } from '@/components/reports/customer-statement';
import { PRINT_CSS } from '@/components/reports/print-css';
import { PrintDate } from '@/components/reports/print-date';
import { rangeLabel } from '@/components/reports/types';
import type {
    CustomerReport,
    ReportColumn,
    ReportCustomerOption,
    ReportFilters,
    Statement,
} from '@/components/reports/types';
import { Page } from '@/components/app';
import { Button } from '@/components/ui/button';
import { formatDayLong } from '@/lib/format';
import { t } from '@/lib/i18n';
import { show as customerShow } from '@/routes/customers';
import { exportMethod, index as reportsIndex, pdf } from '@/routes/reports';

type Props = {
    filters: ReportFilters;
    today: string;
    customers: ReportCustomerOption[];
    drivers: { id: number; name: string }[];
    methods: { value: string; label: string }[];
    columns: ReportColumn[];
    firstDay: string | null;
    report: CustomerReport | null;
    statement: Statement | null;
};

export default function Reports({
    filters: chosen,
    today,
    customers,
    drivers,
    methods,
    columns,
    firstDay,
    report,
    statement,
}: Props) {
    // Columns are shown and hidden here at once; the PDF link carries them along.
    const [shown, setShown] = useState(chosen.columns);
    const filters = { ...chosen, columns: shown };
    const range = rangeLabel(filters.from, filters.to);

    return (
        <Page
            eyebrow={t('Money')}
            title={t('Customer report')}
            description={t(
                'Pick a customer and the dates: see day by day what they got, what they paid and what is receivable.',
            )}
            actions={
                report && (
                    <div className="flex flex-wrap gap-2 print:hidden">
                        <Button
                            asChild
                            className="h-11 rounded-xl font-semibold"
                        >
                            <a
                                href={pdf.url({ query: reportQuery(filters) })}
                                download
                            >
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
                                href={exportMethod.url({
                                    query: reportQuery(filters),
                                })}
                                download
                            >
                                <FileSpreadsheet />
                                {t('Download Excel (CSV)')}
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
                )
            }
        >
            <style>{PRINT_CSS}</style>
            <PrintDate from={filters.from} to={filters.to} />

            <CustomerFilters
                key={filters.customer ?? 'none'}
                filters={filters}
                customers={customers}
                today={today}
                drivers={drivers}
                methods={methods}
                columns={columns}
                firstDay={firstDay}
                onColumns={setShown}
            />

            {report && statement ? (
                <>
                    {/* Who and when: on screen and at the top of the printed sheet */}
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
                        <div className="flex min-w-0 items-center gap-3">
                            <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-orange/10 text-brand-orange print:hidden">
                                <UserRound
                                    className="size-5"
                                    aria-hidden="true"
                                />
                            </span>
                            <div className="min-w-0">
                                <p className="hidden text-sm font-semibold print:block">
                                    {t(
                                        'Abbasi Poultry Supply · Customer report',
                                    )}
                                </p>
                                <h2 className="truncate text-xl font-bold">
                                    {report.customer.name}
                                </h2>
                                <p className="text-sm text-muted-foreground">
                                    <bdi dir="ltr">
                                        {report.customer.phone_display}
                                    </bdi>
                                    {report.customer.area &&
                                        ` · ${report.customer.area}`}
                                    {!report.customer.is_active &&
                                        ` · ${t('Inactive')}`}
                                </p>
                            </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 text-sm font-semibold">
                            <span>{range}</span>
                            {filters.type ? (
                                <TypeBadge type={filters.type} />
                            ) : (
                                <span className="text-muted-foreground">
                                    · {t('All types')}
                                </span>
                            )}
                            <Button
                                variant="ghost"
                                asChild
                                className="h-9 rounded-lg print:hidden"
                            >
                                <Link href={customerShow(report.customer.id)}>
                                    {t('Open customer')}
                                </Link>
                            </Button>
                        </div>
                        <p className="hidden w-full text-xs text-muted-foreground print:block">
                            {t('Printed :today', {
                                today: formatDayLong(today),
                            })}
                        </p>
                    </div>

                    <CustomerStatement
                        statement={statement}
                        columns={columns.filter((c) => shown.includes(c.key))}
                        name={report.customer.name}
                        narrowed={isNarrowed(filters)}
                    />

                    <details className="group print:hidden">
                        <summary className="flex h-11 w-fit cursor-pointer list-none items-center gap-2 rounded-xl border bg-card px-4 text-sm font-semibold [&::-webkit-details-marker]:hidden">
                            <ChevronDown
                                className="size-4 transition-transform group-open:rotate-180"
                                aria-hidden="true"
                            />
                            {t('More details: each order, payment and type')}
                        </summary>
                        <div className="mt-6">
                            <CustomerReportView
                                report={report}
                                filters={filters}
                            />
                        </div>
                    </details>
                </>
            ) : (
                <EmptyState
                    icon={UserSearch}
                    title={t('Choose a customer')}
                    description={t(
                        'Find the customer above by name or phone number. The report shows straight away.',
                    )}
                />
            )}
        </Page>
    );
}

Reports.layout = {
    breadcrumbs: [{ title: t('Reports'), href: reportsIndex() }],
};
