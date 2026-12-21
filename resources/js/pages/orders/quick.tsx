import { Link, router } from '@inertiajs/react';
import { ClipboardCheck, History, Save, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import OrderController from '@/actions/App/Http/Controllers/OrderController';
import { DateNav, EmptyState, Page, Pill, TypeBadge } from '@/components/app';
import { Panel } from '@/components/dashboard/panel';
import { kgPerMaund } from '@/components/orders/kg-per-maund-input';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { t } from '@/lib/i18n';
import {
    deliveryWeight,
    formatBaseQty,
    formatQty,
    MAX_DELIVERY_KG,
    MIN_DELIVERY_KG,
    POULTRY_TYPES,
    toBase,
    toTrade,
    UNIT_LABEL,
} from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { index as ordersIndex, quick as ordersQuick } from '@/routes/orders';
import { cn } from '@/lib/utils';

type Quantities = Record<PoultryType, number>;

type CustomerRow = {
    id: number;
    name: string;
    area: string | null;
    /** The kg of broiler they usually get for a maund. */
    kg_per_maund: number;
    /** Already ordered for this day (kg / pieces), or null. */
    ordered: Quantities | null;
    /** The last order before this day (kg / pieces), or null. */
    last: Quantities | null;
};

type Typed = Record<number, Partial<Record<PoultryType, string>>>;

const number = (text: string | undefined): number => {
    const value = Number((text ?? '').replace(',', '.'));

    return Number.isFinite(value) && value > 0 ? value : 0;
};

/**
 * The quick sheet: every customer in a row, one box per type. Type the
 * numbers, press Save once, and every row with a number becomes an order.
 */
export default function QuickOrders({
    customers,
    ...nav
}: {
    date: string;
    today: string;
    prevDate: string;
    nextDate: string;
    customers: CustomerRow[];
}) {
    const [typed, setTyped] = useState<Typed>({});
    // Kg per maund changed by hand, for these orders only.
    const [kgs, setKgs] = useState<Record<number, string>>({});
    const kgText = (c: CustomerRow) => kgs[c.id] ?? String(c.kg_per_maund);
    const [search, setSearch] = useState('');
    const [saving, setSaving] = useState(false);

    const shown = useMemo(() => {
        const text = search.trim().toLowerCase();

        return text === ''
            ? customers
            : customers.filter((c) =>
                  `${c.name} ${c.area ?? ''}`.toLowerCase().includes(text),
              );
    }, [customers, search]);

    const rows = customers
        .filter((c) => c.ordered === null)
        .map((c) => ({
            customer_id: c.id,
            kg_per_maund: number(typed[c.id]?.broiler) > 0 ? kgText(c) : null,
            items: POULTRY_TYPES.filter(
                (p) => number(typed[c.id]?.[p.value]) > 0,
            ).map((p) => ({
                poultry_type: p.value,
                quantity: number(typed[c.id]?.[p.value]),
                unit: p.tradeUnit,
            })),
        }))
        .filter((row) => row.items.length > 0);

    const totals = POULTRY_TYPES.map((p) => ({
        type: p.value,
        unit: p.tradeUnit,
        total: rows.reduce(
            (sum, row) =>
                sum +
                (row.items.find((i) => i.poultry_type === p.value)?.quantity ??
                    0),
            0,
        ),
    })).filter((row) => row.total > 0);

    const badKg = rows.some(
        (row) =>
            row.kg_per_maund !== null && kgPerMaund(row.kg_per_maund) === null,
    );

    const canFill = customers.some(
        (c) => c.ordered === null && c.last !== null,
    );

    /** Every empty row gets what that customer took the last time. */
    const fillWithLast = () =>
        setTyped((now) => {
            const next: Typed = { ...now };

            for (const c of customers) {
                const anything = POULTRY_TYPES.some(
                    (p) => (now[c.id]?.[p.value] ?? '') !== '',
                );

                if (c.ordered !== null || c.last === null || anything) {
                    continue;
                }

                next[c.id] = Object.fromEntries(
                    POULTRY_TYPES.filter((p) => c.last![p.value] > 0).map(
                        (p) => [
                            p.value,
                            String(toTrade(p.value, c.last![p.value])),
                        ],
                    ),
                );
            }

            return next;
        });

    const save = () =>
        router.post(
            OrderController.storeQuick.url(),
            { delivery_date: nav.date, rows },
            {
                onStart: () => setSaving(true),
                onFinish: () => setSaving(false),
            },
        );

    return (
        <Page
            eyebrow={t('Sell')}
            title={t('Quick orders')}
            description={t(
                'Type what each customer wants and save once. Every row with a number becomes an order.',
            )}
            actions={
                <Button
                    asChild
                    variant="outline"
                    className="h-11 rounded-xl px-5 font-semibold"
                >
                    <Link href={ordersIndex.url({ query: { date: nav.date } })}>
                        <ClipboardCheck />
                        {t('All orders')}
                    </Link>
                </Button>
            }
        >
            <DateNav
                {...nav}
                href={(date) => ordersQuick.url({ query: { date } })}
                todayLabel={t("Today's orders")}
            />

            <Panel className="overflow-hidden">
                <div className="flex flex-wrap items-center gap-2 border-b px-4 py-3 sm:px-5">
                    <div className="relative min-w-52 flex-1 sm:max-w-xs">
                        <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                        <Input
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            placeholder={t('Find a customer')}
                            aria-label={t('Find a customer')}
                            className="h-11 rounded-xl ps-9"
                        />
                    </div>
                    {canFill && (
                        <Button
                            variant="outline"
                            onClick={fillWithLast}
                            className="h-11 rounded-xl font-semibold"
                        >
                            <History />
                            {t('Fill with last order')}
                        </Button>
                    )}
                </div>

                {shown.length === 0 ? (
                    <EmptyState
                        icon={Search}
                        title={t('No customer found')}
                        className="m-4 sm:m-6"
                    />
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full min-w-[760px] text-sm">
                            <thead className="bg-muted/50 text-xs font-semibold text-muted-foreground">
                                <tr>
                                    <th className="px-4 py-3 text-start sm:px-5">
                                        {t('Customer')}
                                    </th>
                                    {POULTRY_TYPES.map((p) => (
                                        <th
                                            key={p.value}
                                            className="w-40 px-2 py-3 text-start"
                                        >
                                            <span className="flex items-center gap-2">
                                                <TypeBadge type={p.value} />
                                                {UNIT_LABEL[p.tradeUnit]}
                                            </span>
                                        </th>
                                    ))}
                                    <th className="w-32 px-2 py-3 text-start">
                                        {t('Broiler: kg per maund')}
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {shown.map((c) => (
                                    <tr
                                        key={c.id}
                                        className={
                                            c.ordered ? 'bg-muted/30' : ''
                                        }
                                    >
                                        <td className="px-4 py-2.5 sm:px-5">
                                            <p className="text-base font-bold">
                                                {c.name}
                                            </p>
                                            <p className="text-xs text-muted-foreground">
                                                {c.ordered
                                                    ? t('Order already made')
                                                    : c.last
                                                      ? t('Last time: :items', {
                                                            items: POULTRY_TYPES.filter(
                                                                (p) =>
                                                                    c.last![
                                                                        p.value
                                                                    ] > 0,
                                                            )
                                                                .map((p) =>
                                                                    formatQty(
                                                                        p.value,
                                                                        c.last![
                                                                            p
                                                                                .value
                                                                        ],
                                                                    ),
                                                                )
                                                                .join(', '),
                                                        })
                                                      : (c.area ?? '')}
                                            </p>
                                        </td>
                                        {POULTRY_TYPES.map((p) => (
                                            <td
                                                key={p.value}
                                                className="px-2 py-2.5"
                                            >
                                                {c.ordered ? (
                                                    c.ordered[p.value] > 0 ? (
                                                        <Pill tone="good">
                                                            {formatQty(
                                                                p.value,
                                                                c.ordered[
                                                                    p.value
                                                                ],
                                                            )}
                                                        </Pill>
                                                    ) : null
                                                ) : (
                                                    <Input
                                                        inputMode="decimal"
                                                        value={
                                                            typed[c.id]?.[
                                                                p.value
                                                            ] ?? ''
                                                        }
                                                        onChange={(e) =>
                                                            setTyped((now) => ({
                                                                ...now,
                                                                [c.id]: {
                                                                    ...now[
                                                                        c.id
                                                                    ],
                                                                    [p.value]:
                                                                        e.target.value.replace(
                                                                            /[^0-9.,]/g,
                                                                            '',
                                                                        ),
                                                                },
                                                            }))
                                                        }
                                                        placeholder="0"
                                                        aria-label={`${c.name} ${p.label}`}
                                                        className="h-11 w-32 rounded-xl text-base font-semibold tabular-nums"
                                                    />
                                                )}
                                            </td>
                                        ))}
                                        <td className="px-2 py-2.5">
                                            {!c.ordered && (
                                                <KgBox
                                                    customer={c}
                                                    value={kgText(c)}
                                                    maund={number(
                                                        typed[c.id]?.broiler,
                                                    )}
                                                    onChange={(kg) =>
                                                        setKgs((now) => ({
                                                            ...now,
                                                            [c.id]: kg,
                                                        }))
                                                    }
                                                />
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Panel>

            {/* What is typed so far, and the one Save button */}
            <div className="sticky bottom-4 z-10 flex flex-wrap items-center gap-3 rounded-2xl border bg-card px-4 py-3 shadow-lg sm:px-5">
                <p className="text-base font-bold">
                    {rows.length === 1
                        ? t('1 order')
                        : t(':count orders', { count: rows.length })}
                </p>
                <p className="flex flex-1 flex-wrap items-center gap-2 text-sm text-muted-foreground">
                    {totals.map((row) => (
                        <span
                            key={row.type}
                            className="flex items-center gap-1.5"
                        >
                            <TypeBadge type={row.type} />
                            {row.total} {UNIT_LABEL[row.unit]}
                        </span>
                    ))}
                </p>
                {badKg && (
                    <p className="text-sm font-semibold text-destructive">
                        {t('Kg per maund must be from :min to :max.', {
                            min: MIN_DELIVERY_KG,
                            max: MAX_DELIVERY_KG,
                        })}
                    </p>
                )}
                <Button
                    onClick={save}
                    disabled={rows.length === 0 || badKg || saving}
                    className="h-12 rounded-xl px-6 text-base font-bold shadow-md shadow-primary/20"
                >
                    <Save />
                    {t('Save orders')}
                </Button>
            </div>
        </Page>
    );
}

/** The kg of broiler this customer gets for a maund: theirs, or changed for this order. */
function KgBox({
    customer,
    value,
    maund,
    onChange,
}: {
    customer: CustomerRow;
    value: string;
    /** Broiler typed in this row, to show what it comes to. */
    maund: number;
    onChange: (value: string) => void;
}) {
    const kg = kgPerMaund(value);

    return (
        <div className="grid gap-1">
            <Input
                inputMode="decimal"
                value={value}
                onChange={(e) =>
                    onChange(
                        e.target.value
                            .replace(',', '.')
                            .replace(/[^0-9.]/g, ''),
                    )
                }
                aria-label={`${customer.name} ${t('Kg per maund')}`}
                aria-invalid={kg === null || undefined}
                className={cn(
                    'h-11 w-24 rounded-xl text-base font-semibold tabular-nums',
                    kg !== null &&
                        kg !== customer.kg_per_maund &&
                        'border-brand-orange text-brand-orange',
                )}
            />
            {kg !== null && maund > 0 && (
                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                    ={' '}
                    {formatBaseQty(
                        'broiler',
                        deliveryWeight('broiler', toBase('broiler', maund), kg),
                    )}
                </span>
            )}
        </div>
    );
}
