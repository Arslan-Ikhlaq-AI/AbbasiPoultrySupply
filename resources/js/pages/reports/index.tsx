import { Link } from '@inertiajs/react';
import { FileSpreadsheet, Printer, UserRound, UserSearch } from 'lucide-react';
import { EmptyState, TypeBadge } from '@/components/app';
import {
    CustomerFilters,
    reportQuery,
} from '@/components/reports/customer-filters';
import { CustomerReportView } from '@/components/reports/customer-report';
import { PRINT_CSS } from '@/components/reports/print-css';
import { rangeLabel } from '@/components/reports/types';
import type {
    CustomerReport,
    ReportCustomerOption,
    ReportFilters,
} from '@/components/reports/types';
import { Page } from '@/components/app';
import { Button } from '@/components/ui/button';
import { formatDayLong } from '@/lib/format';
import { t } from '@/lib/i18n';
import { show as customerShow } from '@/routes/customers';
import { exportMethod, index as reportsIndex } from '@/routes/reports';

type Props = {
    filters: ReportFilters;
    today: string;
    customers: ReportCustomerOption[];
    report: CustomerReport | null;
};

export default function Reports({ filters, today, customers, report }: Props) {
    const range = rangeLabel(filters.from, filters.to);

    return (
        <Page
            eyebrow={t('Money')}
            title={t('Customer report')}
            description={t(
                'Pick a customer, the dates and a type: see every order, what it came to, what was paid and what is still owed.',
            )}
            actions={
                report && (
                    <div className="flex flex-wrap gap-2 print:hidden">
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
                            {t('Print / Save as PDF')}
                        </Button>
                    </div>
                )
            }
        >
            <style>{PRINT_CSS}</style>

            <CustomerFilters
                key={filters.customer ?? 'none'}
                filters={filters}
                customers={customers}
                today={today}
            />

            {report ? (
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

                    <CustomerReportView report={report} filters={filters} />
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
