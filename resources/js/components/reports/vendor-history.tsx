import { formatNumber } from '@/lib/format';
import { t } from '@/lib/i18n';
import { POULTRY } from '@/lib/poultry';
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

const line = 'border-[#14245c] dark:border-blue-200/50';
const cell = cn('border px-2 py-2 text-center sm:px-3', line);
const head = cn(cell, 'bg-[#eef1f8] font-bold dark:bg-white/5');
const small = 'block text-xs font-normal opacity-70';

const dash = (value: number | null) => (value ? formatNumber(value) : '-');

/** One vendor's table. The PDF is the same: views/pdf/vendor-report-vendor.blade.php. */
export function VendorHistoryTable({ vendor }: { vendor: VendorHistory }) {
    return (
        <section>
            <h3 className="mb-3 text-xl font-bold">
                {vendor.kind === 'broker' ? t('Broker') : t('Vendor')}:{' '}
                {vendor.name}
                <bdi dir="ltr" className="ms-3 text-sm font-normal opacity-70">
                    {vendor.phone_display}
                </bdi>
            </h3>
            <div className="overflow-x-auto">
                <table className="w-full min-w-[44rem] border-collapse">
                    <thead>
                        <tr>
                            <th className={head}>{t('Date')}</th>
                            <th className={head}>{t('Type')}</th>
                            <th className={head}>{t('Purchase rate')}</th>
                            <th className={head}>{t('Weight')}</th>
                            <th className={head}>{t('Amount')}</th>
                            <th className={head}>{t('Payment')}</th>
                            <th className={head}>{t('Balance')}</th>
                        </tr>
                    </thead>
                    <tbody>
                        {vendor.opening !== 0 && (
                            <tr>
                                <td className={cell} colSpan={6}>
                                    {t('Balance before')}
                                </td>
                                <Balance value={vendor.opening} />
                            </tr>
                        )}
                        {vendor.rows.map((row, i) => (
                            <tr key={i}>
                                <td className={cn(cell, 'whitespace-nowrap')}>
                                    {row.date.split('-').reverse().join('-')}
                                </td>
                                <td className={cell}>
                                    {row.type ? POULTRY[row.type].label : '-'}
                                    {row.stocking && (
                                        <span className={small}>
                                            {t('Bulk purchase')}
                                        </span>
                                    )}
                                </td>
                                <td className={cell}>{dash(row.rate)}</td>
                                <td className={cell}>{row.weight ?? '-'}</td>
                                <td className={cell}>{dash(row.amount)}</td>
                                <td className={cell}>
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
                                <td className={cell} colSpan={7}>
                                    {t('No pickup or payment in these days.')}
                                </td>
                            </tr>
                        )}
                        <tr className="font-bold">
                            <td className={cell} colSpan={3}>
                                {t('Total')}
                            </td>
                            <td className={cell}>
                                {vendor.weights.length === 0
                                    ? '-'
                                    : vendor.weights.map((w) => (
                                          <span key={w} className="block">
                                              {w}
                                          </span>
                                      ))}
                            </td>
                            <td className={cell}>{dash(vendor.amount)}</td>
                            <td className={cell}>{dash(vendor.paid)}</td>
                            <Balance value={vendor.closing} />
                        </tr>
                    </tbody>
                </table>
            </div>
            {vendor.open_guarantees > 0 && (
                <p className="mt-2 text-sm opacity-70">
                    {t(
                        'Pickups on guarantee not finished yet, so not counted here: :count',
                        { count: vendor.open_guarantees },
                    )}
                </p>
            )}
        </section>
    );
}

function Balance({ value }: { value: number }) {
    return (
        <td className={cell}>
            {dash(Math.abs(value))}
            {value < 0 && <span className={small}>{t('advance')}</span>}
        </td>
    );
}
