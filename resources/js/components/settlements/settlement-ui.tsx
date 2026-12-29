import {
    AlertTriangle,
    CheckCircle2,
    CircleDashed,
    Lock,
    LockOpen,
    Printer,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { useState } from 'react';
import SettlementController from '@/actions/App/Http/Controllers/SettlementController';
import { FormDialog } from '@/components/app';
import { Panel } from '@/components/dashboard/panel';
import { PrintDate } from '@/components/reports/print-date';
import { Button } from '@/components/ui/button';
import { formatDayLong, formatRupees } from '@/lib/format';
import { dateLocale, t } from '@/lib/i18n';
import { cn } from '@/lib/utils';
import type { Settlement } from './types';

export const th = 'px-3 py-2.5 text-start font-semibold whitespace-nowrap';
export const td = 'px-3 py-2.5 align-top';
export const num = 'text-end tabular-nums whitespace-nowrap';
export const tableClass = 'w-full text-sm print:text-[10px]';
export const theadClass =
    'border-b bg-muted/50 text-xs text-muted-foreground print:bg-transparent';

const when = new Intl.DateTimeFormat(dateLocale, {
    day: 'numeric',
    month: 'short',
    hour: 'numeric',
    minute: '2-digit',
});

/** "Rs 0" is quiet, anything else is plain. */
export function Money({
    value,
    tone,
    className,
}: {
    value: number;
    /** owed: red when above zero. diff: red when short, green when over. */
    tone?: 'owed' | 'diff';
    className?: string;
}) {
    const colour =
        value === 0
            ? 'text-muted-foreground'
            : tone === 'owed' && value > 0
              ? 'font-bold text-status-critical-text'
              : tone === 'diff'
                ? value < 0
                    ? 'font-bold text-status-critical-text'
                    : 'font-bold text-status-good-text'
                : '';

    return (
        <span className={cn('tabular-nums', colour, className)}>
            {tone === 'diff' && value > 0 ? '+' : ''}
            {formatRupees(value)}
        </span>
    );
}

/** A row of figures at the top of a report. */
export function Tiles({
    items,
}: {
    items: {
        label: string;
        value: string;
        hint?: string;
        tone?: 'good' | 'critical' | 'brand';
    }[];
}) {
    return (
        <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4 print:grid-cols-4">
            {items.map((item) => (
                <div
                    key={item.label}
                    className={cn(
                        'rounded-2xl border bg-card p-4 shadow-card print:break-inside-avoid print:shadow-none',
                        item.tone === 'brand' &&
                            'border-primary/30 bg-primary/[0.04]',
                    )}
                >
                    <dt className="text-xs font-semibold text-muted-foreground">
                        {item.label}
                    </dt>
                    <dd
                        className={cn(
                            'mt-1 text-lg leading-tight font-bold tabular-nums sm:text-xl',
                            item.tone === 'critical' &&
                                'text-status-critical-text',
                            item.tone === 'good' && 'text-status-good-text',
                        )}
                    >
                        {item.value}
                    </dd>
                    {item.hint && (
                        <p className="mt-1 text-xs text-muted-foreground">
                            {item.hint}
                        </p>
                    )}
                </div>
            ))}
        </dl>
    );
}

/** A titled white card holding one table of the report. */
export function Section({
    title,
    description,
    action,
    children,
    className,
}: {
    title: string;
    description?: ReactNode;
    action?: ReactNode;
    children: ReactNode;
    className?: string;
}) {
    return (
        <Panel
            className={cn(
                'overflow-hidden print:break-inside-avoid print:shadow-none',
                className,
            )}
        >
            <header className="flex flex-wrap items-start justify-between gap-3 border-b px-5 py-4 sm:px-6">
                <div className="min-w-0">
                    <h2 className="text-base font-bold">{title}</h2>
                    {description && (
                        <p className="mt-1 text-xs font-medium text-muted-foreground">
                            {description}
                        </p>
                    )}
                </div>
                {action}
            </header>
            {children}
        </Panel>
    );
}

export function Empty({ children }: { children: ReactNode }) {
    return (
        <p className="px-5 py-6 text-center text-sm text-muted-foreground sm:px-6">
            {children}
        </p>
    );
}

/** The printed sheet's heading (hidden on screen). */
export function PrintHeading({ title, date }: { title: string; date: string }) {
    return (
        <>
            <PrintDate from={date} />
            <div className="hidden border-b pb-3 print:block">
                <p className="text-lg font-bold">
                    {t('Abbasi Poultry Supply · :print_title', {
                        print_title: title,
                    })}
                </p>
                <p className="text-sm">{formatDayLong(date)}</p>
            </div>
        </>
    );
}

/**
 * Where the day stands (settled or not), with the buttons to settle,
 * unsettle and print.
 */
export function SettlementBar({
    kind,
    date,
    settlement,
    changed,
    canSettle,
    nothingMessage,
    onSettle,
}: {
    kind: 'driver' | 'account';
    date: string;
    settlement: Settlement | null;
    changed: boolean;
    /** False when there is nothing on this day to settle. */
    canSettle: boolean;
    nothingMessage: string;
    onSettle: () => void;
}) {
    const [confirmUnsettle, setConfirmUnsettle] = useState(false);
    const settled = settlement?.settled ?? false;

    return (
        <>
            <div
                className={cn(
                    'flex flex-wrap items-center gap-3 rounded-2xl border p-4 sm:px-5',
                    settled
                        ? 'border-status-good/40 bg-status-good/[0.07]'
                        : 'bg-card shadow-card',
                    'print:border-0 print:bg-transparent print:p-0 print:shadow-none',
                )}
            >
                <span
                    className={cn(
                        'flex size-11 shrink-0 items-center justify-center rounded-xl print:hidden',
                        settled
                            ? 'bg-status-good/15 text-status-good-text'
                            : 'bg-muted text-muted-foreground',
                    )}
                >
                    {settled ? (
                        <Lock className="size-5" aria-hidden="true" />
                    ) : (
                        <CircleDashed className="size-5" aria-hidden="true" />
                    )}
                </span>

                <div className="min-w-0 flex-1">
                    <p className="flex flex-wrap items-center gap-2 text-base font-bold">
                        {settled ? (
                            <>
                                <CheckCircle2
                                    className="size-4.5 text-status-good-text"
                                    aria-hidden="true"
                                />
                                {t('Settled')}
                            </>
                        ) : (
                            t('Not settled yet')
                        )}
                    </p>
                    <p className="text-sm text-muted-foreground">
                        {settled && settlement?.settled_at
                            ? t('By :name on :when', {
                                  name: settlement.settled_by ?? t('someone'),
                                  when: when.format(
                                      new Date(settlement.settled_at),
                                  ),
                              })
                            : settlement?.unsettled_at
                              ? t(
                                    'Opened again by :name on :when. Check it and settle again.',
                                    {
                                        name:
                                            settlement.unsettled_by ??
                                            t('someone'),
                                        when: when.format(
                                            new Date(settlement.unsettled_at),
                                        ),
                                    },
                                )
                              : canSettle
                                ? t(
                                      'Check the figures below, then settle the day.',
                                  )
                                : nothingMessage}
                    </p>
                    {settled && settlement?.note && (
                        <p className="mt-1 text-sm">
                            <span className="font-semibold">{t('Note:')}</span>{' '}
                            {settlement.note}
                        </p>
                    )}
                </div>

                <div className="flex flex-wrap gap-2 print:hidden">
                    <Button
                        variant="outline"
                        onClick={() => window.print()}
                        className="h-11 rounded-xl bg-card font-semibold"
                    >
                        <Printer />
                        {t('Print')}
                    </Button>
                    {settled ? (
                        <Button
                            variant="outline"
                            onClick={() => setConfirmUnsettle(true)}
                            className="h-11 rounded-xl bg-card font-semibold"
                        >
                            <LockOpen />
                            {t('Unsettle')}
                        </Button>
                    ) : (
                        <Button
                            onClick={onSettle}
                            disabled={!canSettle}
                            className="h-11 rounded-xl px-5 font-bold shadow-sm shadow-primary/25"
                        >
                            <Lock />
                            {t('Settle this day')}
                        </Button>
                    )}
                </div>
            </div>

            {settled && changed && (
                <p
                    role="alert"
                    className="flex items-start gap-2.5 rounded-xl border border-status-warning/40 bg-status-warning/10 px-4 py-3 text-sm font-medium text-status-warning-text print:hidden"
                >
                    <AlertTriangle
                        className="mt-0.5 size-4 shrink-0"
                        aria-hidden="true"
                    />
                    {t(
                        'Something for this day was changed after it was settled. The figures below are as they were when settled. Unsettle to see the new figures, then settle again.',
                    )}
                </p>
            )}

            <FormDialog
                open={confirmUnsettle}
                onOpenChange={setConfirmUnsettle}
                title={t('Unsettle :date?', { date: formatDayLong(date) })}
                description={t(
                    'The day opens again with the latest figures. You can change what you need and then settle it again. The amounts you typed in are kept.',
                )}
                action={SettlementController.unsettle.form(kind)}
                submitLabel={t('Unsettle')}
                destructive
            >
                <input type="hidden" name="date" value={date} />
            </FormDialog>
        </>
    );
}
