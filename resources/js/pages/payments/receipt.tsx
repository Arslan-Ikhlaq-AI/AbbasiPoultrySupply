import { Link } from '@inertiajs/react';
import {
    ArrowLeft,
    Ban,
    CheckCircle2,
    MessageCircle,
    Printer,
    UserRound,
} from 'lucide-react';
import { useState } from 'react';
import PaymentController from '@/actions/App/Http/Controllers/PaymentController';
import { Field, FormDialog, Page, PostButton } from '@/components/app';
import { formatDate } from '@/components/payments/format';
import { PrintDate } from '@/components/reports/print-date';
import { ClearancePill } from '@/components/payments/status';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDayLong, formatRupees, formatTime } from '@/lib/format';
import { locale, t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { show as customerShow } from '@/routes/customers';
import {
    history as historyRoute,
    index as paymentsIndex,
    receipt as receiptRoute,
} from '@/routes/payments';
import type { Payment } from '@/types/app';

type Props = {
    receipt: string;
    /** The parts of this receipt, in the order the money was used. */
    payments: Payment[];
    customer: {
        id: number;
        name: string;
        phone: string;
        phone_display: string;
        area: string | null;
        address: string | null;
        /** What the customer owes now (negative = advance). */
        balance: number;
    };
    business: { name: string };
    today: string;
};

/** A4 portrait, only the receipt, light colours. */
const RECEIPT_PRINT_CSS = `
@media print {
    @page { size: A4 portrait; margin: 12mm; }
    [data-slot="sidebar"],
    [data-slot="sidebar-inset"] > header,
    [data-sonner-toaster] { display: none !important; }
    [data-slot="sidebar-wrapper"],
    [data-slot="sidebar-inset"] { min-height: 0 !important; }
    :root, .dark {
        --background: #ffffff; --foreground: #0b1530;
        --card: #ffffff; --card-foreground: #0b1530;
        --muted: #edf0f6; --muted-foreground: #5a6479;
        --border: #d3d9e4;
        --status-good-text: #006c10; --status-warning-text: #8a5a00; --status-critical-text: #b42318;
    }
}`;

const ones = [
    '',
    'One',
    'Two',
    'Three',
    'Four',
    'Five',
    'Six',
    'Seven',
    'Eight',
    'Nine',
    'Ten',
    'Eleven',
    'Twelve',
    'Thirteen',
    'Fourteen',
    'Fifteen',
    'Sixteen',
    'Seventeen',
    'Eighteen',
    'Nineteen',
];
const tens = [
    '',
    '',
    'Twenty',
    'Thirty',
    'Forty',
    'Fifty',
    'Sixty',
    'Seventy',
    'Eighty',
    'Ninety',
];

function belowHundred(n: number): string {
    return n < 20
        ? ones[n]
        : `${tens[Math.floor(n / 10)]}${n % 10 ? ' ' + ones[n % 10] : ''}`;
}

function belowThousand(n: number): string {
    const h = Math.floor(n / 100);
    const rest = n % 100;

    return [h ? `${ones[h]} Hundred` : '', rest ? belowHundred(rest) : '']
        .filter(Boolean)
        .join(' ');
}

/** 125000 -> "One Lakh Twenty Five Thousand" (Pakistani numbering). */
function inWords(amount: number): string {
    let n = Math.floor(Math.abs(amount));

    if (n === 0) {
        return 'Zero';
    }

    const parts: string[] = [];
    const crore = Math.floor(n / 10_000_000);
    n %= 10_000_000;
    const lakh = Math.floor(n / 100_000);
    n %= 100_000;
    const thousand = Math.floor(n / 1000);
    n %= 1000;

    if (crore) {
        parts.push(`${belowThousand(crore)} Crore`);
    }

    if (lakh) {
        parts.push(`${belowHundred(lakh)} Lakh`);
    }

    if (thousand) {
        parts.push(`${belowHundred(thousand)} Thousand`);
    }

    if (n) {
        parts.push(belowThousand(n));
    }

    return parts.join(' ');
}

function paidFor(p: Payment): string {
    if (p.kind === 'delivery' && p.order) {
        return t('Delivery :number of :delivery_date', {
            number: p.order.number,
            delivery_date: formatDate(p.order.delivery_date),
        });
    }

    return p.kind === 'opening_balance'
        ? t('Opening balance')
        : t('Advance (kept for next time)');
}

/**
 * One payment receipt: what was received, how, what it paid off and what
 * the customer owes now. Print it or send it on WhatsApp.
 */
export default function PaymentReceipt({
    receipt,
    payments,
    customer,
    business,
}: Props) {
    const [bouncing, setBouncing] = useState(false);
    const first = payments[0];
    const total =
        Math.round(payments.reduce((sum, p) => sum + p.amount, 0) * 100) / 100;
    const status = first.status;
    const note = payments
        .map((p) =>
            (p.note ?? '')
                .replace(/^(Opening balance|Advance)\.\s*/, '')
                .trim(),
        )
        .find((n) => n !== '');

    const shareText = [
        `*${business.name}*`,
        t('Payment receipt :receipt', { receipt }),
        `${t('Date')}: ${formatDate(first.paid_on)}`,
        `${t('Received from')}: ${customer.name}`,
        `${t('Amount')}: ${formatRupees(total)} (${t(first.method_label)}${first.reference ? ` #${first.reference}` : ''})`,
        status === 'pending' ? `${t('Status')}: ${t('Waiting to clear')}` : '',
        status === 'bounced' ? `${t('Status')}: ${t('Bounced')}` : '',
        customer.balance > 0
            ? `${t('Balance due')}: ${formatRupees(customer.balance)}`
            : customer.balance < 0
              ? `${t('Advance with us')}: ${formatRupees(-customer.balance)}`
              : t('Nothing left to pay. Thank you!'),
    ]
        .filter(Boolean)
        .join('\n');

    return (
        <Page
            eyebrow={t('Payments')}
            title={t('Receipt :receipt', { receipt })}
            actions={
                <div className="flex flex-wrap gap-2 print:hidden">
                    <Button
                        variant="outline"
                        asChild
                        className="h-11 rounded-xl bg-card font-semibold"
                    >
                        <a
                            href={`https://wa.me/${customer.phone}?text=${encodeURIComponent(shareText)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            <MessageCircle className="text-[#128c4b] dark:text-[#3ddc84]" />
                            {t('Send on WhatsApp')}
                        </a>
                    </Button>
                    <Button
                        onClick={() => window.print()}
                        className="h-11 rounded-xl font-bold"
                    >
                        <Printer />
                        {t('Print / Save as PDF')}
                    </Button>
                </div>
            }
        >
            <style>{RECEIPT_PRINT_CSS}</style>
            <PrintDate from={first.paid_on} />

            <div className="flex flex-wrap items-center gap-2 print:hidden">
                <Button variant="ghost" asChild className="h-10 rounded-xl">
                    <Link href={historyRoute()}>
                        <ArrowLeft className="rtl:rotate-180" />
                        {t('All payments')}
                    </Link>
                </Button>
                <Button variant="ghost" asChild className="h-10 rounded-xl">
                    <Link href={customerShow(customer.id)}>
                        <UserRound />
                        {t('Open customer')}
                    </Link>
                </Button>

                {status === 'pending' && (
                    <div className="ms-auto flex flex-wrap items-center gap-2 rounded-xl border border-status-warning/40 bg-status-warning/10 px-3 py-2">
                        <span className="text-sm font-semibold text-status-warning-text">
                            {t('Has the money arrived?')}
                        </span>
                        <PostButton
                            action={PaymentController.clear.form(receipt)}
                            className="h-9 rounded-lg font-semibold"
                        >
                            <CheckCircle2 />
                            {t('Yes, received')}
                        </PostButton>
                        <Button
                            variant="outline"
                            onClick={() => setBouncing(true)}
                            className="h-9 rounded-lg bg-card font-semibold text-status-critical-text"
                        >
                            <Ban />
                            {t('It bounced')}
                        </Button>
                    </div>
                )}
            </div>

            <article
                className={cn(
                    'relative mx-auto w-full max-w-3xl overflow-hidden rounded-2xl border bg-card shadow-card print:max-w-none print:rounded-none print:border-0 print:shadow-none',
                )}
            >
                {status === 'bounced' && (
                    <div
                        className="pointer-events-none absolute inset-0 flex items-center justify-center"
                        aria-hidden="true"
                    >
                        <span className="-rotate-12 rounded-xl border-4 border-status-critical/40 px-6 py-2 text-5xl font-black tracking-widest text-status-critical/30 uppercase">
                            {t('Bounced')}
                        </span>
                    </div>
                )}

                <header className="flex flex-wrap items-start justify-between gap-4 border-b bg-muted/40 px-6 py-5 sm:px-8">
                    <div>
                        <p className="text-xl font-extrabold">
                            {business.name}
                        </p>
                        <p className="text-sm font-semibold text-muted-foreground">
                            {t('Payment receipt')}
                        </p>
                    </div>
                    <div className="text-end">
                        <p className="text-sm font-bold tabular-nums">
                            {t('No. :receipt', { receipt })}
                        </p>
                        <p className="text-sm text-muted-foreground">
                            {formatDayLong(first.paid_on)}
                            {first.created_at &&
                                ` · ${formatTime(first.created_at)}`}
                        </p>
                        <div className="mt-1.5">
                            <ClearancePill status={status} />
                        </div>
                    </div>
                </header>

                <div className="grid gap-6 px-6 py-6 sm:px-8">
                    <div className="flex flex-wrap items-end justify-between gap-4">
                        <div className="min-w-0">
                            <p className="text-xs font-semibold text-muted-foreground uppercase">
                                {t('Received from')}
                            </p>
                            <p className="text-lg font-bold">{customer.name}</p>
                            <p className="text-sm text-muted-foreground">
                                <bdi dir="ltr">{customer.phone_display}</bdi>
                                {customer.area && ` · ${customer.area}`}
                            </p>
                            {customer.address && (
                                <p className="text-sm text-muted-foreground">
                                    {customer.address}
                                </p>
                            )}
                        </div>
                        <div className="text-end">
                            <p className="text-xs font-semibold text-muted-foreground uppercase">
                                {t('Amount')}
                            </p>
                            <p
                                className={cn(
                                    'text-3xl font-extrabold tabular-nums',
                                    status === 'bounced' && 'line-through',
                                )}
                            >
                                {formatRupees(total)}
                            </p>
                        </div>
                    </div>

                    {locale === 'en' && (
                        <p className="rounded-xl bg-muted/60 px-4 py-2.5 text-sm">
                            <span className="font-semibold text-muted-foreground">
                                {t('In words')}:
                            </span>{' '}
                            <span className="font-bold">
                                Rupees {inWords(total)} Only
                            </span>
                        </p>
                    )}

                    <dl className="grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
                        <Detail
                            label={t('Paid by')}
                            value={t(first.method_label)}
                        />
                        <Detail
                            label={
                                first.method === 'cheque'
                                    ? t('Cheque number')
                                    : t('Reference')
                            }
                            value={first.reference ?? '—'}
                        />
                        <Detail
                            label={t('Taken by')}
                            value={
                                first.source === 'delivery'
                                    ? t('Driver at delivery')
                                    : t('Cashier')
                            }
                        />
                        <Detail
                            label={t('Received by')}
                            value={first.collected_by?.name ?? '—'}
                        />
                    </dl>

                    <div className="overflow-x-auto rounded-xl border">
                        <table className="w-full text-sm">
                            <thead className="bg-muted/50 text-xs font-semibold text-muted-foreground">
                                <tr>
                                    <th className="px-4 py-2.5 text-start">
                                        {t('Paid for')}
                                    </th>
                                    <th className="px-4 py-2.5 text-end">
                                        {t('Balance before')}
                                    </th>
                                    <th className="px-4 py-2.5 text-end">
                                        {t('Paid')}
                                    </th>
                                    <th className="px-4 py-2.5 text-end">
                                        {t('Balance after')}
                                    </th>
                                </tr>
                            </thead>
                            <tbody className="divide-y">
                                {payments.map((p) => (
                                    <tr key={p.id}>
                                        <td className="px-4 py-2.5 font-semibold">
                                            {paidFor(p)}
                                        </td>
                                        <td className="px-4 py-2.5 text-end tabular-nums">
                                            {p.kind === 'advance'
                                                ? '—'
                                                : formatRupees(
                                                      p.balance_before,
                                                  )}
                                        </td>
                                        <td className="px-4 py-2.5 text-end font-bold tabular-nums">
                                            {formatRupees(p.amount)}
                                        </td>
                                        <td className="px-4 py-2.5 text-end tabular-nums">
                                            {p.kind === 'advance'
                                                ? '—'
                                                : formatRupees(p.balance_after)}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                            <tfoot className="border-t-2 bg-muted/30">
                                <tr>
                                    <td
                                        className="px-4 py-2.5 font-bold"
                                        colSpan={2}
                                    >
                                        {t('Total')}
                                    </td>
                                    <td className="px-4 py-2.5 text-end font-extrabold tabular-nums">
                                        {formatRupees(total)}
                                    </td>
                                    <td />
                                </tr>
                            </tfoot>
                        </table>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border px-4 py-3">
                        <span className="text-sm font-semibold text-muted-foreground">
                            {t('Customer balance now')}
                        </span>
                        <span
                            className={cn(
                                'text-lg font-bold tabular-nums',
                                customer.balance > 0
                                    ? 'text-status-critical-text'
                                    : 'text-status-good-text',
                            )}
                        >
                            {customer.balance > 0
                                ? t('Balance due :balance', {
                                      balance: formatRupees(customer.balance),
                                  })
                                : customer.balance < 0
                                  ? t(':balance advance', {
                                        balance: formatRupees(
                                            -customer.balance,
                                        ),
                                    })
                                  : t('Nothing left to pay')}
                        </span>
                    </div>

                    {(note ||
                        status !== 'cleared' ||
                        (first.cleared_on &&
                            first.cleared_on !== first.paid_on)) && (
                        <div className="grid gap-1 text-sm">
                            {status === 'pending' && (
                                <p className="font-semibold text-status-warning-text">
                                    {t(
                                        'This payment is waiting to clear. It is final once the money is in our account.',
                                    )}
                                </p>
                            )}
                            {status === 'cleared' &&
                                first.cleared_on &&
                                first.cleared_on !== first.paid_on && (
                                    <p className="font-semibold text-status-good-text">
                                        {t('Cleared on :date', {
                                            date: formatDate(first.cleared_on),
                                        })}
                                    </p>
                                )}
                            {status === 'bounced' && (
                                <p className="font-semibold text-status-critical-text">
                                    {[
                                        first.bounced_on
                                            ? t('Bounced on :date', {
                                                  date: formatDate(
                                                      first.bounced_on,
                                                  ),
                                              })
                                            : t('Bounced'),
                                        first.status_note,
                                    ]
                                        .filter(Boolean)
                                        .join(' · ')}
                                    {' · '}
                                    {t('No longer counted as paid')}
                                </p>
                            )}
                            {note && (
                                <p className="text-muted-foreground italic">
                                    {note}
                                </p>
                            )}
                        </div>
                    )}

                    <div className="mt-6 grid grid-cols-2 gap-10 pt-4 text-center text-xs text-muted-foreground">
                        <div className="border-t pt-2">
                            {t('Received by (signature)')}
                        </div>
                        <div className="border-t pt-2">
                            {t('Customer (signature)')}
                        </div>
                    </div>
                </div>
            </article>

            <FormDialog
                open={bouncing}
                onOpenChange={setBouncing}
                title={t('Did this payment bounce?')}
                description={t(
                    ':amount from :name will stop counting as paid. The deliveries it paid will be receivable again.',
                    { amount: formatRupees(total), name: customer.name },
                )}
                action={PaymentController.bounce.form(receipt)}
                submitLabel={t('Mark as bounced')}
                destructive
            >
                {(errors) => (
                    <Field
                        label={t('Why did it bounce?')}
                        htmlFor="receipt-bounce-reason"
                        error={errors.reason}
                        optional
                    >
                        <Input
                            id="receipt-bounce-reason"
                            name="reason"
                            maxLength={255}
                            placeholder={t(
                                'e.g. Insufficient funds, signature mismatch',
                            )}
                            className="h-12"
                        />
                    </Field>
                )}
            </FormDialog>
        </Page>
    );
}

function Detail({ label, value }: { label: string; value: string }) {
    return (
        <div className="min-w-0">
            <dt className="text-xs font-semibold text-muted-foreground">
                {label}
            </dt>
            <dd className="truncate font-semibold">{value}</dd>
        </div>
    );
}

PaymentReceipt.layout = (props: Props) => ({
    breadcrumbs: [
        { title: t('Payments'), href: paymentsIndex() },
        { title: t('Received'), href: historyRoute() },
        {
            title: t('Receipt :receipt', { receipt: props.receipt }),
            href: receiptRoute(props.receipt),
        },
    ],
});
