import { TypeBadge } from '@/components/app';
import { Section } from '@/components/settlements/settlement-ui';
import { formatNumber } from '@/lib/format';
import { t } from '@/lib/i18n';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';

/** App\Services\VendorHistoryService::report(). */
export type VendorHistory = {
    id: number;
    name: string;
    kind: string;
    phone_display: string;
    /** What we owed before the first day (negative = paid in advance). */
    opening: number;
    closing: number;
    rows: {
        date: string;
        type: PoultryType | null;
        rate: number | null;
        weight: string | null;
        stocking: boolean;
        /** Taken on guarantee: "Picked 100 pcs, 90 pcs delivered, ...". */
        guarantee: string | null;
        amount: number | null;
        payment: number | null;
        methods: string[];
        balance: number;
    }[];
    pickups: number;
    amount: number;
    paid: number;
    weights: string[];
    open_guarantees: number;
};

export type VendorReportData = {
    vendors: VendorHistory[];
    totals: {
        vendors: number;
        pickups: number;
        amount: number;
        paid: number;
        owed: number;
        advance: number;
    };
};

const cell = 'px-4 py-2.5 text-start align-top sm:px-5 print:px-2 print:py-1.5';
const end = cn(cell, 'text-end whitespace-nowrap');
const small = 'block text-xs font-normal text-muted-foreground';

const dash = (value: number | null) => (value ? formatNumber(value) : '-');

/** One vendor's table. The PDF is the same: views/pdf/vendor-report-vendor.blade.php. */
export function VendorHistoryTable({ vendor }: { vendor: VendorHistory }) {
    return (
        <Section
            title={`${vendor.kind === 'broker' ? t('Broker') : t('Vendor')}: ${vendor.name}`}
            description={<bdi dir="ltr">{vendor.phone_display}</bdi>}
            className="tabular-nums print:break-inside-auto"
        >
            <div className="overflow-x-auto print:overflow-visible">
                <table className="w-full min-w-[44rem] text-sm print:min-w-0 print:text-xs">
                    <thead className="border-b bg-muted/50 text-xs text-muted-foreground">
                        <tr>
                            <th className={cell}>{t('Date')}</th>
                            <th className={cell}>{t('Type')}</th>
                            <th className={end}>{t('Purchase rate')}</th>
                            <th className={end}>{t('Weight')}</th>
                            <th className={end}>{t('Amount')}</th>
                            <th className={end}>{t('Payment')}</th>
                            <th className={end}>{t('Balance')}</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y">
                        {vendor.opening !== 0 && (
                            <tr>
                                <td className={cell} colSpan={6}>
                                    {t('Balance before')}
                                </td>
                                <Balance value={vendor.opening} />
                            </tr>
                        )}
                        {vendor.rows.map((row, i) => (
                            <tr key={i} className="print:break-inside-avoid">
                                <td className={cn(cell, 'whitespace-nowrap')}>
                                    {row.date.split('-').reverse().join('-')}
                                </td>
                                <td className={cell}>
                                    {row.type ? (
                                        <TypeBadge type={row.type} />
                                    ) : (
                                        '-'
                                    )}
                                    {row.stocking && (
                                        <span className={small}>
                                            {t('Bulk purchase')}
                                        </span>
                                    )}
                                    {row.guarantee && (
                                        <span className={small}>
                                            {t('On guarantee')}: {row.guarantee}
                                        </span>
                                    )}
                                </td>
                                <td className={end}>{dash(row.rate)}</td>
                                <td className={end}>{row.weight ?? '-'}</td>
                                <td className={end}>{dash(row.amount)}</td>
                                <td className={end}>
                                    {dash(row.payment)}
                                    {row.methods.length > 0 && (
                                        <span className={small}>
                                            {row.methods
                                                .map((m) => t(m))
                                                .join(', ')}
                                        </span>
                                    )}
                                </td>
                                <Balance value={row.balance} />
                            </tr>
                        ))}
                        {vendor.rows.length === 0 && (
                            <tr>
                                <td
                                    className={cn(
                                        cell,
                                        'py-6 text-center text-muted-foreground',
                                    )}
                                    colSpan={7}
                                >
                                    {t('No pickup or payment in these days.')}
                                </td>
                            </tr>
                        )}
                        <tr className="border-t-2 bg-muted/40 font-bold print:break-inside-avoid">
                            <td className={cell} colSpan={3}>
                                {t('Total')}
                            </td>
                            <td className={end}>
                                {vendor.weights.length === 0
                                    ? '-'
                                    : vendor.weights.map((w) => (
                                          <span key={w} className="block">
                                              {w}
                                          </span>
                                      ))}
                            </td>
                            <td className={end}>{dash(vendor.amount)}</td>
                            <td className={end}>{dash(vendor.paid)}</td>
                            <Balance value={vendor.closing} />
                        </tr>
                    </tbody>
                </table>
            </div>
            {vendor.open_guarantees > 0 && (
                <p className="border-t px-5 py-3 text-sm text-muted-foreground sm:px-6">
                    {t(
                        'Pickups on guarantee not finished yet, so not counted here: :count',
                        { count: vendor.open_guarantees },
                    )}
                </p>
            )}
        </Section>
    );
}

function Balance({ value }: { value: number }) {
    return (
        <td className={end}>
            {dash(Math.abs(value))}
            {value < 0 && <span className={small}>{t('advance')}</span>}
        </td>
    );
}
