import { Link } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    ArrowRight,
    Ban,
    Banknote,
    CheckCircle2,
    Hash,
    Landmark,
    PackageCheck,
    PiggyBank,
    Printer,
    ScrollText,
    Smartphone,
    Trash2,
    Truck,
    UserRound,
    Wallet,
} from 'lucide-react';
import { useState } from 'react';
import PaymentController from '@/actions/App/Http/Controllers/PaymentController';
import { Field, FormDialog, Pill, PostButton } from '@/components/app';
import { formatDate } from '@/components/payments/format';
import { ClearancePill } from '@/components/payments/status';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatRupees, formatTime } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import { show as customerShow } from '@/routes/customers';
import { receipt as receiptRoute } from '@/routes/payments';
import type { Payment, PaymentMethod } from '@/types/app';

const methodIcon: Record<PaymentMethod, LucideIcon> = {
    cash: Banknote,
    bank: Landmark,
    easypaisa: Smartphone,
    jazzcash: Smartphone,
    online: Smartphone,
    cheque: ScrollText,
};

/** One hand-over of money. It can pay several deliveries (same receipt). */
type Receipt = {
    key: string;
    first: Payment;
    parts: Payment[];
    total: number;
    note: string;
};

// The server starts the note of these rows with what the money was used for.
const NOTE_PREFIX = /^(Opening balance|Advance)\.\s*/;

function groupByReceipt(payments: Payment[]): Receipt[] {
    const groups = new Map<string, Payment[]>();

    payments.forEach((payment) => {
        const key = payment.receipt || `payment-${payment.id}`;
        groups.set(key, [...(groups.get(key) ?? []), payment]);
    });

    return [...groups.entries()].map(([key, rows]) => {
        // Oldest part first: the order the money was used in.
        const parts = [...rows].sort((a, b) => a.id - b.id);

        return {
            key,
            first: parts[0],
            parts,
            total:
                Math.round(parts.reduce((sum, p) => sum + p.amount, 0) * 100) /
                100,
            note:
                parts
                    .map((p) => (p.note ?? '').replace(NOTE_PREFIX, '').trim())
                    .find((note) => note !== '') ?? '',
        };
    });
}

type PartKind = 'delivery' | 'opening' | 'advance';

function partKind(payment: Payment): PartKind {
    if (payment.order) {
        return 'delivery';
    }

    return payment.balance_before > 0 ||
        (payment.note ?? '').startsWith('Opening balance')
        ? 'opening'
        : 'advance';
}

function partLabel(payment: Payment): string {
    const kind = partKind(payment);

    if (kind === 'delivery' && payment.order) {
        return t('Delivery :number · :delivery_date', {
            number: payment.order.number,
            delivery_date: formatDate(payment.order.delivery_date),
        });
    }

    return kind === 'opening' ? t('Opening balance') : t('Advance');
}

const partIcon: Record<PartKind, LucideIcon> = {
    delivery: PackageCheck,
    opening: Wallet,
    advance: PiggyBank,
};

/**
 * A list of money received: who paid, how much, how, what it was for, what
 * was still owed before and after, and whether the money has arrived.
 * Cheques waiting to clear can be marked received or bounced; the owner can
 * remove a wrong entry.
 */
export function PaymentHistory({
    payments,
    showCustomer = false,
    showDate = false,
    customerName,
    canRemove = false,
    canManage = true,
}: {
    payments: Payment[];
    /** Payments page: show the customer and the time instead of the date. */
    showCustomer?: boolean;
    /** With showCustomer: also show the date (lists covering many days). */
    showDate?: boolean;
    /** Used in the "remove" question when the rows do not carry the customer. */
    customerName?: string;
    canRemove?: boolean;
    /** Show "Received" / "Bounced" for payments waiting to clear. */
    canManage?: boolean;
}) {
    const [removing, setRemoving] = useState<Payment | null>(null);
    const [bouncing, setBouncing] = useState<Receipt | null>(null);
    const receipts = groupByReceipt(payments);
    const removingName = removing?.customer?.name ?? customerName;

    return (
        <>
            <ul className="divide-y">
                {receipts.map((receipt) => (
                    <ReceiptRow
                        key={receipt.key}
                        receipt={receipt}
                        showCustomer={showCustomer}
                        showDate={showDate}
                        onRemove={canRemove ? setRemoving : undefined}
                        onBounce={canManage ? setBouncing : undefined}
                    />
                ))}
            </ul>

            <FormDialog
                open={bouncing !== null}
                onOpenChange={(open) => !open && setBouncing(null)}
                title={t('Did this payment bounce?')}
                description={
                    bouncing
                        ? t(
                              ':amount from :name will stop counting as paid. The deliveries it paid will be receivable again.',
                              {
                                  amount: formatRupees(bouncing.total),
                                  name:
                                      bouncing.first.customer?.name ??
                                      customerName ??
                                      t('the customer'),
                              },
                          )
                        : ''
                }
                action={
                    bouncing
                        ? PaymentController.bounce.form(bouncing.key)
                        : null
                }
                submitLabel={t('Mark as bounced')}
                destructive
                formKey={bouncing?.key}
            >
                {(errors) => (
                    <Field
                        label={t('Why did it bounce?')}
                        htmlFor="bounce-reason"
                        error={errors.reason}
                        optional
                    >
                        <Input
                            id="bounce-reason"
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

            <FormDialog
                open={removing !== null}
                onOpenChange={(open) => !open && setRemoving(null)}
                title={t('Remove this payment?')}
                description={
                    removing
                        ? t(
                              ':amount:value (:removing) will be removed. This money will be receivable from the customer again.',
                              {
                                  amount: formatRupees(removing.amount),
                                  value: removingName
                                      ? ' ' +
                                        t('from :removing_name', {
                                            removing_name: removingName,
                                        })
                                      : '',
                                  removing: partLabel(removing),
                              },
                          )
                        : ''
                }
                action={
                    removing
                        ? PaymentController.destroy.form(removing.id)
                        : null
                }
                submitLabel={t('Remove payment')}
                destructive
                formKey={removing?.id}
            />
        </>
    );
}

function ReceiptRow({
    receipt,
    showCustomer,
    showDate,
    onRemove,
    onBounce,
}: {
    receipt: Receipt;
    showCustomer: boolean;
    showDate: boolean;
    onRemove?: (payment: Payment) => void;
    onBounce?: (receipt: Receipt) => void;
}) {
    const { first, parts, total, note } = receipt;
    const MethodIcon = methodIcon[first.method] ?? Banknote;
    const byDriver = first.source === 'delivery';
    const status = first.status ?? 'cleared';
    const bounced = status === 'bounced';

    return (
        <li
            className={cn(
                'flex flex-wrap items-start gap-x-4 gap-y-3 px-4 py-4 sm:px-6',
                status === 'pending' && 'bg-status-warning/5',
                bounced && 'bg-status-critical/5',
            )}
        >
            <div className="min-w-0 flex-1 basis-64">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 font-bold">
                    {showCustomer && first.customer ? (
                        <Link
                            href={customerShow(first.customer.id)}
                            className="truncate rounded hover:underline focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none"
                        >
                            {first.customer.name}
                        </Link>
                    ) : (
                        <span>{formatDate(first.paid_on)}</span>
                    )}
                    <span className="text-xs font-medium text-muted-foreground tabular-nums">
                        {[
                            showCustomer && showDate
                                ? formatDate(first.paid_on)
                                : null,
                            showCustomer && !showDate && first.created_at
                                ? formatTime(first.created_at)
                                : null,
                            first.receipt
                                ? t('Receipt :receipt', {
                                      receipt: first.receipt,
                                  })
                                : null,
                        ]
                            .filter(Boolean)
                            .join(' · ')}
                    </span>
                </p>

                <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1.5">
                    <ClearancePill status={status} />
                    <Pill tone="muted" icon={MethodIcon}>
                        {t(first.method_label)}
                    </Pill>
                    {first.reference && (
                        <span className="inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-xs font-semibold tabular-nums">
                            <Hash
                                className="size-3 text-muted-foreground"
                                aria-label={t('Reference')}
                            />
                            {first.reference}
                        </span>
                    )}
                    {byDriver ? (
                        <Pill tone="info" icon={Truck}>
                            {t('Driver at delivery')}
                        </Pill>
                    ) : (
                        <Pill tone="good" icon={Wallet}>
                            {t('Cashier')}
                        </Pill>
                    )}
                    {first.collected_by && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground">
                            <UserRound
                                className="size-3.5"
                                aria-hidden="true"
                            />
                            {t('Taken by :name', {
                                name: first.collected_by.name,
                            })}
                        </span>
                    )}
                </div>

                {/* What the money was used for */}
                <ul className="mt-2.5 grid gap-1.5">
                    {parts.map((part) => {
                        const kind = partKind(part);
                        const PartIcon = partIcon[kind];

                        return (
                            <li
                                key={part.id}
                                className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-muted/50 px-3 py-2 text-sm"
                            >
                                <span className="inline-flex items-center gap-1.5 font-semibold">
                                    <PartIcon
                                        className="size-4 shrink-0 text-muted-foreground"
                                        aria-hidden="true"
                                    />
                                    {partLabel(part)}
                                </span>
                                {parts.length > 1 && (
                                    <span className="font-bold tabular-nums">
                                        {formatRupees(part.amount)}
                                    </span>
                                )}
                                {kind === 'advance' ? (
                                    <span className="text-xs text-muted-foreground">
                                        {t('Extra money, kept for next time')}
                                    </span>
                                ) : (
                                    <span className="inline-flex flex-wrap items-center gap-1 text-xs text-muted-foreground tabular-nums">
                                        {t('Receivable was :balance_before', {
                                            balance_before: formatRupees(
                                                part.balance_before,
                                            ),
                                        })}
                                        <ArrowRight
                                            className="size-3"
                                            aria-label={t('then')}
                                        />
                                        {part.balance_after > 0
                                            ? t(':balance_after left', {
                                                  balance_after: formatRupees(
                                                      part.balance_after,
                                                  ),
                                              })
                                            : t('fully paid')}
                                    </span>
                                )}
                                {onRemove && !bounced && (
                                    <Button
                                        type="button"
                                        variant="ghost"
                                        size="sm"
                                        onClick={() => onRemove(part)}
                                        className="ms-auto h-9 rounded-lg text-muted-foreground hover:text-destructive"
                                    >
                                        <Trash2 />
                                        {t('Remove')}
                                    </Button>
                                )}
                            </li>
                        );
                    })}
                </ul>

                {note && (
                    <p className="mt-1.5 text-xs text-muted-foreground italic">
                        {note}
                    </p>
                )}
                {status === 'cleared' &&
                    first.cleared_on &&
                    first.cleared_on !== first.paid_on && (
                        <p className="mt-1.5 text-xs font-medium text-status-good-text">
                            {t('Cleared on :date', {
                                date: formatDate(first.cleared_on),
                            })}
                        </p>
                    )}
                {bounced && (
                    <p className="mt-1.5 text-xs font-semibold text-status-critical-text">
                        {[
                            first.bounced_on
                                ? t('Bounced on :date', {
                                      date: formatDate(first.bounced_on),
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
            </div>

            <div className="flex basis-40 flex-col items-end gap-2 text-end">
                <div>
                    <p
                        className={cn(
                            'text-lg leading-tight font-bold tabular-nums',
                            bounced
                                ? 'text-muted-foreground line-through'
                                : status === 'pending'
                                  ? 'text-status-warning-text'
                                  : 'text-status-good-text',
                        )}
                    >
                        {formatRupees(total)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                        {bounced
                            ? t('bounced')
                            : status === 'pending'
                              ? t('waiting to clear')
                              : t('received')}
                    </p>
                </div>

                <div className="flex flex-wrap justify-end gap-1.5">
                    {status === 'pending' && onBounce && (
                        <>
                            <PostButton
                                action={PaymentController.clear.form(
                                    receipt.key,
                                )}
                                size="sm"
                                className="h-9 rounded-lg font-semibold"
                            >
                                <CheckCircle2 />
                                {t('Received')}
                            </PostButton>
                            <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                onClick={() => onBounce(receipt)}
                                className="h-9 rounded-lg font-semibold text-status-critical-text"
                            >
                                <Ban />
                                {t('Bounced')}
                            </Button>
                        </>
                    )}
                    {first.receipt && (
                        <Button
                            variant="ghost"
                            size="sm"
                            asChild
                            className="h-9 rounded-lg text-muted-foreground"
                        >
                            <Link href={receiptRoute(first.receipt)}>
                                <Printer />
                                {t('Receipt')}
                            </Link>
                        </Button>
                    )}
                </div>
            </div>
        </li>
    );
}
