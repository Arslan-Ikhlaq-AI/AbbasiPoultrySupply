import { useState } from 'react';
import MoneyController from '@/actions/App/Http/Controllers/MoneyController';
import {
    Field,
    FormDialog,
    moneyInputClass,
    RupeePrefix,
} from '@/components/app';
import { Button } from '@/components/ui/button';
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
import type { AccountKey, AccountRow } from './types';

/**
 * "Move money to bank": cash put in the bank, or Easypaisa / JazzCash money
 * sent to it. It only changes where the money is, never how much there is.
 */
export function MoveMoneyDialog({
    from,
    onClose,
    accounts,
    date,
    today,
}: {
    /** The account the money leaves; null = closed. */
    from: AccountKey | null;
    onClose: () => void;
    accounts: AccountRow[];
    date: string;
    today: string;
}) {
    return (
        <FormDialog
            open={from !== null}
            onOpenChange={(open) => !open && onClose()}
            formKey={from ?? undefined}
            title={t('Move money to bank')}
            description={t(
                'Cash you put in the bank, or Easypaisa / JazzCash money you sent to the bank account.',
            )}
            action={from ? MoneyController.store.form() : null}
        >
            {(errors) =>
                from && (
                    <MoveFields
                        start={from}
                        accounts={accounts}
                        date={date}
                        today={today}
                        errors={errors}
                    />
                )
            }
        </FormDialog>
    );
}

function MoveFields({
    start,
    accounts,
    date,
    today,
    errors,
}: {
    start: AccountKey;
    accounts: AccountRow[];
    date: string;
    today: string;
    errors: Record<string, string>;
}) {
    const [from, setFrom] = useState<string>(start);
    const [to, setTo] = useState<string>(start === 'bank' ? 'cash' : 'bank');
    const [amount, setAmount] = useState('');

    const source = accounts.find((a) => a.account === from);
    const target = accounts.find((a) => a.account === to);
    const has = source?.balance ?? 0;
    const moving = Number(amount) || 0;
    const round = (value: number) => Math.round(value * 100) / 100;

    return (
        <>
            <div className="grid gap-4 sm:grid-cols-2">
                <AccountField
                    label={t('From')}
                    name="from_account"
                    value={from}
                    onChange={setFrom}
                    accounts={accounts}
                    error={errors.from_account}
                />
                <AccountField
                    label={t('To')}
                    name="to_account"
                    value={to}
                    onChange={setTo}
                    accounts={accounts}
                    error={errors.to_account}
                />
            </div>

            <Field
                label={t('Amount')}
                htmlFor="move-amount"
                error={errors.amount}
            >
                <div className="flex flex-wrap gap-2">
                    <div className="relative min-w-40 flex-1">
                        <RupeePrefix />
                        <Input
                            id="move-amount"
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
                            className={moneyInputClass}
                        />
                    </div>
                    {has > 0 && (
                        <Button
                            type="button"
                            variant="outline"
                            onClick={() => setAmount(String(has))}
                            className="h-12 rounded-xl px-4 font-semibold"
                        >
                            {t('All :amount', { amount: formatRupees(has) })}
                        </Button>
                    )}
                </div>
            </Field>

            {source && target && from !== to && (
                <dl
                    className="grid gap-2 rounded-xl bg-muted px-4 py-3 text-sm"
                    aria-live="polite"
                >
                    {[
                        { row: source, after: round(has - moving) },
                        { row: target, after: round(target.balance + moving) },
                    ].map(({ row, after }) => (
                        <div
                            key={row.account}
                            className="flex items-center justify-between gap-3"
                        >
                            <dt className="font-semibold text-muted-foreground">
                                {t(':account after this', {
                                    account: t(row.label),
                                })}
                            </dt>
                            <dd
                                className={cn(
                                    'text-base font-bold tabular-nums',
                                    after < 0 && 'text-status-critical-text',
                                )}
                            >
                                {formatRupees(after)}
                            </dd>
                        </div>
                    ))}
                    {moving > has && (
                        <p className="font-medium text-status-critical-text">
                            {t(
                                'This is more than the account has. Check the amount.',
                            )}
                        </p>
                    )}
                </dl>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
                <Field
                    label={t('Date')}
                    htmlFor="move-date"
                    error={errors.moved_on}
                >
                    <Input
                        id="move-date"
                        name="moved_on"
                        type="date"
                        required
                        defaultValue={date}
                        max={today}
                        className="h-12"
                    />
                </Field>
                <Field
                    label={t('Slip / transaction no.')}
                    htmlFor="move-reference"
                    error={errors.reference}
                    optional
                >
                    <Input
                        id="move-reference"
                        name="reference"
                        maxLength={100}
                        className="h-12"
                    />
                </Field>
            </div>

            <Field
                label={t('Note')}
                htmlFor="move-note"
                error={errors.note}
                optional
            >
                <Input
                    id="move-note"
                    name="note"
                    maxLength={500}
                    placeholder={t('e.g. Who went to the bank')}
                    className="h-12"
                />
            </Field>
        </>
    );
}

export function AccountField({
    label,
    name,
    value,
    onChange,
    accounts,
    error,
}: {
    label: string;
    name: string;
    value: string;
    onChange: (value: string) => void;
    accounts: AccountRow[];
    error?: string;
}) {
    return (
        <Field label={label} error={error}>
            <Select name={name} value={value} onValueChange={onChange}>
                <SelectTrigger className="h-12 w-full" aria-label={label}>
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    {accounts.map((a) => (
                        <SelectItem key={a.account} value={a.account}>
                            {t(a.label)}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </Field>
    );
}
