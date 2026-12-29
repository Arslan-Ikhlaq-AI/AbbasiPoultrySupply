import { FileSpreadsheet, Printer } from 'lucide-react';
import { Page } from '@/components/app';
import { MoneyAccounts } from '@/components/money/money-accounts';
import { PRINT_CSS } from '@/components/reports/print-css';
import { PrintDate } from '@/components/reports/print-date';
import { RangeFilter } from '@/components/reports/range-filter';
import { RangeCash } from '@/components/reports/cash-summary';
import {
    CashPanel,
    CollectionsPanel,
    CustomersTable,
    DriversSection,
    ExpensesSection,
    OrdersPanel,
    PeriodsTable,
    ProfitPanel,
    PurchasesPanel,
    StandingPanel,
    TypesTable,
    VendorsTable,
} from '@/components/reports/summary-sections';
import type { OverallReport } from '@/components/reports/summary-types';
import { rangeLabel } from '@/components/reports/types';
import { Tiles } from '@/components/settlements/settlement-ui';
import { Button } from '@/components/ui/button';
import { formatDayLong, formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { summary as summaryRoute, summaryExport } from '@/routes/reports';

type Props = {
    from: string;
    to: string;
    today: string;
    report: OverallReport;
};

export default function SummaryReport({ from, to, today, report }: Props) {
    const { orders, purchases, result, collections, cash, now } = report;
    const spent = result.expenses + result.driver_payments;

    return (
        <Page
            eyebrow={t('Money')}
            title={t('Overall summary')}
            description={t(
                'Everything in the business between two dates: orders, sales, vendor purchases, expenses, drivers, money in and out, and profit.',
            )}
            actions={
                <div className="flex flex-wrap gap-2 print:hidden">
                    <Button
                        variant="outline"
                        asChild
                        className="h-11 rounded-xl bg-card font-semibold"
                    >
                        <a
                            href={summaryExport.url({ query: { from, to } })}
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
            }
        >
            <style>{PRINT_CSS}</style>
            <PrintDate from={from} to={to} />

            <RangeFilter
                from={from}
                to={to}
                today={today}
                url={(range) => summaryRoute.url({ query: range })}
            />

            {/* Printed pages only: say what this sheet is */}
            <div className="hidden border-b pb-3 print:block">
                <p className="text-lg font-bold">
                    {t('Abbasi Poultry Supply · :print_title', {
                        print_title: t('Overall summary'),
                    })}
                </p>
                <p className="text-sm">
                    {rangeLabel(from, to)} ·{' '}
                    {report.days === 1
                        ? t('1 day')
                        : t(':days days', { days: report.days })}
                </p>
                <p className="text-xs text-muted-foreground">
                    {t('Printed :today', { today: formatDayLong(today) })}
                </p>
            </div>

            <Tiles
                items={[
                    {
                        label: t('Sales (delivered)'),
                        value: formatRupees(result.sales),
                        hint:
                            orders.totals.delivered === 1
                                ? t(':count delivered order', {
                                      count: orders.totals.delivered,
                                  })
                                : t(':count delivered orders', {
                                      count: orders.totals.delivered,
                                  }),
                        tone: 'brand',
                    },
                    {
                        label: t('Vendor purchases'),
                        value: formatRupees(purchases.totals.amount),
                        hint:
                            purchases.totals.purchases === 1
                                ? t(':count purchase', {
                                      count: purchases.totals.purchases,
                                  })
                                : t(':count purchases', {
                                      count: purchases.totals.purchases,
                                  }),
                    },
                    {
                        label: t('Expenses and driver pay'),
                        value: formatRupees(spent),
                        hint: t('Driver pay :amount', {
                            amount: formatRupees(result.driver_payments),
                        }),
                    },
                    {
                        label: t('Net profit (estimate)'),
                        value: formatRupees(result.net_profit),
                        tone: result.net_profit < 0 ? 'critical' : 'good',
                    },
                    {
                        label: t('Received from customers'),
                        value: formatRupees(collections.totals.amount),
                        tone: 'good',
                    },
                    {
                        label: t('Paid out'),
                        value: formatRupees(cash.out),
                        hint: t('Vendors, expenses and drivers'),
                    },
                    {
                        label: t('Receivable from customers now'),
                        value: formatRupees(now.outstanding),
                        tone: now.outstanding > 0 ? 'critical' : undefined,
                    },
                    {
                        label: t('Payable to vendors now'),
                        value: formatRupees(now.vendor_payable),
                    },
                ]}
            />

            <RangeCash balance={report.balance} from={from} to={to} />
            <MoneyAccounts
                accounts={report.accounts}
                total={report.balance.total}
                date={to}
                today={today}
            />

            <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2">
                <ProfitPanel report={report} />
                <OrdersPanel report={report} />
            </div>

            <TypesTable report={report} />

            <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2">
                <PurchasesPanel report={report} />
                <CollectionsPanel report={report} />
            </div>

            <VendorsTable report={report} />
            <CustomersTable report={report} />
            <ExpensesSection report={report} />
            <DriversSection report={report} />

            <div className="grid gap-6 lg:grid-cols-2 print:grid-cols-2">
                <CashPanel report={report} />
                <StandingPanel report={report} />
            </div>

            <PeriodsTable report={report} />
        </Page>
    );
}

SummaryReport.layout = {
    breadcrumbs: [{ title: t('Overall summary'), href: summaryRoute() }],
};
