import { ArrowDown, Hourglass, Info } from 'lucide-react';
import { useState } from 'react';
import PaymentController from '@/actions/App/Http/Controllers/PaymentController';
import {
    Field,
    FormDialog,
    moneyInputClass,
    RupeePrefix,
} from '@/components/app';
import { formatDate } from '@/components/payments/format';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { formatRupees } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { Option } from '@/types/app';

/** Who is paying, and (optionally) for which delivery. */
export type PaymentTarget = {
    customer: { id: number; name: string; balance: number };
    order?: {
        id: number;
        number: string;
        delivery_date: string;
        outstanding: number;
    } | null;
};

/** Used when the page does not get the list from the server. */
const METHODS: Option[] = [
    { value: 'cash', label: t('Cash') },
    { value: 'bank', label: t('Bank transfer') },
    { value: 'online', label: t('JazzCash / Easypaisa') },
    { value: 'cheque', label: t('Cheque') },
];

/**
 * "Receive payment": money a customer hands over. Used on the Payments page
 * and on a customer's own page. Without a chosen delivery the server pays
 * the oldest deliveries first.
 */
export function PaymentDialog({
    target,
    onClose,
    today,
    methods = METHODS,
}: {
    /** null = closed. */
    target: PaymentTarget | null;
    onClose: () => void;
    /** YYYY-MM-DD; payments cannot be dated later than this. */
    today: string;
    methods?: Option[];
}) {
    return (
        <FormDialog
            open={target !== null}
            onOpenChange={(open) => !open && onClose()}
            title={t('Receive payment')}
            description={
                target
                    ? target.order
                        ? t(':name · delivery :number of :delivery_date', {
                              name: target.customer.name,
                              number: target.order.number,
                              delivery_date: formatDate(
                                  target.order.delivery_date,
                              ),
                          })
                        : target.customer.name
                    : ''
            }
            action={target ? PaymentController.store.form() : null}
            submitLabel={t('Save payment')}
            formKey={
                target
                    ? `${target.customer.id}-${target.order?.id ?? 'all'}`
                    : 'none'
            }
        >
            {(errors) =>
                target && (
                    <PaymentFields
                        target={target}
                        today={today}
                        methods={methods}
                        errors={errors}
                    />
                )
            }
        </FormDialog>
    );
}

function PaymentFields({
    target,
    today,
    methods,
    errors,
}: {
    target: PaymentTarget;
    today: string;
    methods: Option[];
    errors: Record<string, string>;
}) {
    const { customer, order } = target;
    const [amount, setAmount] = useState('');
    const [method, setMethod] = useState(methods[0]?.value ?? 'cash');
    // A cheque is not money yet: it waits to clear unless the cashier says otherwise.
    const [waiting, setWaiting] = useState(method === 'cheque');
    const canWait = method === 'cheque' || method === 'bank';

    const owes = Math.max(0, customer.balance);
    // What "Full amount" means: this delivery, or everything the customer owes.
    const due = order ? order.outstanding : owes;
    const typed = Number(amount);
    const paying = amount !== '' && Number.isFinite(typed) ? typed : 0;
    const left = Math.round((customer.balance - paying) * 100) / 100;

    const quick = [
        { label: t('Full amount'), value: due },
        { label: t('Half'), value: Math.round(due / 2) },
    ].filter((q) => q.value > 0);

    return (
        <>
            <input type="hidden" name="customer_id" value={customer.id} />
            {order && <input type="hidden" name="order_id" value={order.id} />}

            <Field
                label={t('Money received')}
                htmlFor="payment-amount"
                error={errors.amount ?? errors.customer_id ?? errors.order_id}
            >
                <div className="relative">
                    <RupeePrefix />
                    <Input
                        id="payment-amount"
                        name="amount"
                        type="number"
                        inputMode="decimal"
                        min="0.01"
                        step="0.01"
                        required
                        autoFocus
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder="0"
                        className={cn(
                            moneyInputClass,
                            'h-14 text-2xl md:text-2xl',
                        )}
                    />
                </div>
                {quick.length > 0 && (
                    <div className="grid grid-cols-2 gap-2">
                        {quick.map((q) => (
                            <Button
                                key={q.label}
                                type="button"
                                variant="outline"
                                onClick={() => setAmount(String(q.value))}
                                className="h-auto min-h-11 flex-col gap-0 rounded-xl py-1.5 font-semibold"
                            >
                                <span>{q.label}</span>
                                <span className="text-xs font-medium text-muted-foreground tabular-nums">
                                    {formatRupees(q.value)}
                                </span>
                            </Button>
                        ))}
                    </div>
                )}
            </Field>

            {/* Live: what the customer owes now and after this payment */}
            <div
                className="grid gap-1 rounded-xl bg-muted px-4 py-3"
                aria-live="polite"
            >
                <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-semibold text-muted-foreground">
                        {customer.balance < 0
                            ? t('Advance now')
                            : t('Owes now')}
                    </span>
                    <span className="text-lg font-bold tabular-nums">
                        {formatRupees(Math.abs(customer.balance))}
                    </span>
                </div>
                {order && (
                    <div className="flex items-center justify-between gap-3 text-sm text-muted-foreground">
                        <span>{t('For this delivery')}</span>
                        <span className="font-semibold tabular-nums">
                            {formatRupees(order.outstanding)}
                        </span>
                    </div>
                )}
                <ArrowDown
                    className="mx-auto size-4 text-muted-foreground"
                    aria-hidden="true"
                />
                <div className="flex items-center justify-between gap-3">
                    <span className="text-sm font-semibold text-muted-foreground">
                        {t('After this payment')}
                    </span>
                    {left > 0 ? (
                        <span className="text-lg font-bold text-status-critical-text tabular-nums">
                            {t(':left left', { left: formatRupees(left) })}
                        </span>
                    ) : left < 0 ? (
                        <span className="text-lg font-bold text-status-good-text tabular-nums">
                            {t(':left advance', { left: formatRupees(-left) })}
                        </span>
                    ) : (
                        <span className="text-lg font-bold text-status-good-text">
                            {t('Nothing left to pay')}
                        </span>
                    )}
                </div>
            </div>

            <p className="flex items-start gap-2 text-xs text-muted-foreground">
                <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                {order
                    ? t(
                          'This delivery is paid first. Any extra money pays the oldest deliveries.',
                      )
                    : t('The oldest deliveries are paid first.')}
            </p>

            <div className="grid gap-4 sm:grid-cols-2">
                <Field
                    label={t('Date')}
                    htmlFor="payment-date"
                    error={errors.paid_on}
                >
                    <Input
                        id="payment-date"
                        name="paid_on"
                        type="date"
                        defaultValue={today}
                        max={today}
                        required
                        className="h-12"
                    />
                </Field>
                <Field label={t('Paid by')} error={errors.method}>
                    <Select
                        name="method"
                        value={method}
                        onValueChange={(value) => {
                            setMethod(value);
                            setWaiting(value === 'cheque');
                        }}
                    >
                        <SelectTrigger className="h-12 w-full">
                            <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                            {methods.map((m) => (
                                <SelectItem key={m.value} value={m.value}>
                                    {t(m.label)}
                                </SelectItem>
                            ))}
                        </SelectContent>
                    </Select>
                </Field>
            </div>

            {method !== 'cash' && (
                <Field
                    label={
                        method === 'cheque'
                            ? t('Cheque number')
                            : t('Transaction ID')
                    }
                    htmlFor="payment-reference"
                    error={errors.reference}
                    optional
                >
                    <Input
                        id="payment-reference"
                        name="reference"
                        maxLength={100}
                        placeholder={
                            method === 'cheque'
                                ? t('e.g. 00451278, Meezan Bank')
                                : t('e.g. TID 8812345678')
                        }
                        className="h-12"
                    />
                </Field>
            )}

            {canWait && (
                <label className="flex cursor-pointer items-start gap-3 rounded-xl border bg-status-warning/8 px-4 py-3">
                    <input
                        type="hidden"
                        name="pending"
                        value={waiting ? '1' : '0'}
                    />
                    <Checkbox
                        checked={waiting}
                        onCheckedChange={(checked) =>
                            setWaiting(checked === true)
                        }
                        className="mt-0.5"
                    />
                    <span className="grid gap-0.5">
                        <span className="flex items-center gap-1.5 text-sm font-bold">
                            <Hourglass
                                className="size-4 text-status-warning-text"
                                aria-hidden="true"
                            />
                            {t('Not in the account yet')}
                        </span>
                        <span className="text-xs text-muted-foreground">
                            {t(
                                'It counts as paid now and shows as “Waiting to clear”. Mark it received when the money arrives, or bounced if it does not.',
                            )}
                        </span>
                    </span>
                </label>
            )}

            <Field
                label={t('Note')}
                htmlFor="payment-note"
                error={errors.note}
                optional
            >
                <Input
                    id="payment-note"
                    name="note"
                    maxLength={500}
                    placeholder={t('e.g. Who brought the money')}
                    className="h-12"
                />
            </Field>
        </>
    );
}
