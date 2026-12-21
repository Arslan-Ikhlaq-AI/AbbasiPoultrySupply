import { usePage } from '@inertiajs/react';
import type { LucideIcon } from 'lucide-react';
import {
    CircleHelp,
    Equal,
    HeartCrack,
    PencilLine,
    Scale,
    TrendingDown,
    TrendingUp,
    UserRound,
} from 'lucide-react';
import { useState } from 'react';
import WarehouseController from '@/actions/App/Http/Controllers/WarehouseController';
import {
    Field,
    FormDialog,
    QuantityInput,
    TypeBadge,
    TypePicker,
} from '@/components/app';
import { Input } from '@/components/ui/input';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { t } from '@/lib/i18n';
import { tripLabel } from '@/lib/trips';
import { formatQty, formatQtyLong } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import { cn } from '@/lib/utils';
import type { Trip } from '@/types/app';

type Errors = Record<string, string>;

/** A local date as YYYY-MM-DD, `back` days before today. */
function localDay(back = 0): string {
    const d = new Date();
    d.setDate(d.getDate() - back);

    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Stock still on a driver's vehicle for one poultry type. */
export type UnsettledStock = {
    trip: Trip;
    poultry_type: PoultryType;
    quantity: number;
    /** The driver who took the vehicle over after this one, if it was shared. */
    next_driver: string | null;
};

/**
 * Optional driver picker. Sends `trip_id` (empty when "no driver" is chosen).
 */
function TripSelect({
    id,
    trips,
    noneLabel,
    onChange,
}: {
    id: string;
    trips: Trip[];
    noneLabel: string;
    /** The chosen trip, or null for "no driver". */
    onChange?: (tripId: string | null) => void;
}) {
    const [value, setValue] = useState('none');

    return (
        <>
            <input
                type="hidden"
                name="trip_id"
                value={value === 'none' ? '' : value}
            />
            <Select
                value={value}
                onValueChange={(next) => {
                    setValue(next);
                    onChange?.(next === 'none' ? null : next);
                }}
            >
                <SelectTrigger id={id} className="h-12 w-full">
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value="none">{noneLabel}</SelectItem>
                    {trips.map((trip) => (
                        <SelectItem key={trip.id} value={String(trip.id)}>
                            {tripLabel(trip)}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </>
    );
}

/* ------------------------------------------------------------------ */
/* Stock returned                                                      */
/* ------------------------------------------------------------------ */

export function ReturnDialog({
    open,
    onOpenChange,
    trips,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    trips: Trip[];
}) {
    return (
        <FormDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('Stock returned')}
            description={t(
                'Unsold stock that came back. It is added to the warehouse.',
            )}
            action={WarehouseController.storeReturn.form()}
            submitLabel={t('Save return')}
        >
            {(errors) => <ReturnFields trips={trips} errors={errors} />}
        </FormDialog>
    );
}

function ReturnFields({ trips, errors }: { trips: Trip[]; errors: Errors }) {
    const [type, setType] = useState<PoultryType>('broiler');

    return (
        <>
            <Field label={t('What came back?')} error={errors.poultry_type}>
                <TypePicker
                    name="poultry_type"
                    value={type}
                    onChange={setType}
                />
            </Field>

            <Field
                label={t('How much?')}
                htmlFor="return-quantity"
                error={errors.quantity ?? errors.weight ?? errors.unit}
            >
                {/* It comes off a vehicle, so a kg is weight after the road. */}
                <QuantityInput
                    key={type}
                    id="return-quantity"
                    type={type}
                    weightName="weight"
                    delivery
                    autoFocus
                />
            </Field>

            <Field
                label={t('Which driver brought it back?')}
                htmlFor="return-trip"
                optional
                error={errors.trip_id}
                hint={
                    trips.length === 0
                        ? t('No drivers are out today.')
                        : t('Choose the driver so it is taken off his vehicle.')
                }
            >
                <TripSelect
                    id="return-trip"
                    trips={trips}
                    noneLabel={t('No driver / not sure')}
                />
            </Field>

            <Field
                label={t('Note')}
                htmlFor="return-note"
                optional
                error={errors.note}
            >
                <Input
                    id="return-note"
                    name="note"
                    maxLength={500}
                    className="h-12"
                    placeholder={t('e.g. Shop was closed')}
                />
            </Field>
        </>
    );
}

/* ------------------------------------------------------------------ */
/* Record a loss                                                       */
/* ------------------------------------------------------------------ */

type LossReason = 'dead' | 'weight' | 'missing' | 'other';

const LOSS_REASONS: { value: LossReason; label: string; icon: LucideIcon }[] = [
    { value: 'dead', label: 'Dead birds', icon: HeartCrack },
    { value: 'weight', label: 'Weight loss', icon: Scale },
    { value: 'missing', label: 'Missing', icon: CircleHelp },
    { value: 'other', label: 'Other', icon: PencilLine },
];

export function LossDialog({
    open,
    onOpenChange,
    trips,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    trips: Trip[];
}) {
    return (
        <FormDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('Record a loss')}
            description={t(
                'Stock that is gone and cannot be sold. It is taken off the count.',
            )}
            action={WarehouseController.storeLoss.form()}
            submitLabel={t('Save loss')}
            destructive
        >
            {(errors) => <LossFields trips={trips} errors={errors} />}
        </FormDialog>
    );
}

function LossFields({ trips, errors }: { trips: Trip[]; errors: Errors }) {
    const [type, setType] = useState<PoultryType>('broiler');
    const [reason, setReason] = useState<LossReason>('dead');
    const [details, setDetails] = useState('');
    const [onVehicle, setOnVehicle] = useState(false);

    const label = LOSS_REASONS.find((r) => r.value === reason)?.label ?? '';
    const text = details.trim();
    // What is saved: "Dead birds", "Dead birds: 3 in crate 2", or the typed words.
    const saved =
        reason === 'other' ? text : text ? `${label}: ${text}` : label;

    return (
        <>
            <Field label={t('What was lost?')} error={errors.poultry_type}>
                <TypePicker
                    name="poultry_type"
                    value={type}
                    onChange={setType}
                />
            </Field>

            <Field
                label={t('How much?')}
                htmlFor="loss-quantity"
                error={errors.quantity ?? errors.weight ?? errors.unit}
            >
                {/* On a vehicle a kg is weight after the road; in the warehouse it is as stored. */}
                <QuantityInput
                    key={type}
                    id="loss-quantity"
                    type={type}
                    inKg
                    weightName={onVehicle ? 'weight' : undefined}
                    delivery={onVehicle}
                    autoFocus
                />
            </Field>

            <Field label={t('Why?')} error={errors.reason}>
                <input type="hidden" name="reason" value={saved} />
                <div
                    role="radiogroup"
                    aria-label={t('Reason for the loss')}
                    className="grid grid-cols-2 gap-2"
                >
                    {LOSS_REASONS.map((r) => {
                        const Icon = r.icon;
                        const selected = r.value === reason;

                        return (
                            <button
                                key={r.value}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                onClick={() => setReason(r.value)}
                                className={cn(
                                    'flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 px-3 py-2 text-sm font-bold transition-colors focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
                                    selected
                                        ? 'border-primary bg-primary text-primary-foreground'
                                        : 'border-border bg-card text-foreground hover:bg-muted',
                                )}
                            >
                                <Icon
                                    className="size-4 shrink-0"
                                    aria-hidden="true"
                                />
                                {t(r.label)}
                            </button>
                        );
                    })}
                </div>
                <Input
                    value={details}
                    onChange={(e) => setDetails(e.target.value)}
                    required={reason === 'other'}
                    maxLength={400}
                    className="h-12"
                    aria-label={
                        reason === 'other'
                            ? t('What happened?')
                            : t('More details')
                    }
                    placeholder={
                        reason === 'other'
                            ? t('Write what happened')
                            : t('More details (optional)')
                    }
                />
            </Field>

            <Field
                label={t('Where was it lost?')}
                htmlFor="loss-trip"
                error={errors.trip_id}
                hint={t('Choose a driver only if it was lost on his vehicle.')}
            >
                <TripSelect
                    id="loss-trip"
                    trips={trips}
                    noneLabel={t('In the warehouse')}
                    onChange={(tripId) => setOnVehicle(tripId !== null)}
                />
            </Field>

            <Field
                label={t('When did it happen?')}
                htmlFor="loss-date"
                error={errors.movement_date}
                hint={t(
                    'Found it later? Choose the day it happened so the daily report is right.',
                )}
            >
                <Input
                    id="loss-date"
                    name="movement_date"
                    type="date"
                    required
                    defaultValue={localDay()}
                    min={localDay(31)}
                    max={localDay()}
                    className="h-12"
                />
            </Field>
        </>
    );
}

/* ------------------------------------------------------------------ */
/* Count & correct                                                     */
/* ------------------------------------------------------------------ */

export function CountDialog({
    open,
    onOpenChange,
    balances,
}: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** What the app says is in the warehouse now, per type. */
    balances: Record<PoultryType, number>;
}) {
    return (
        <FormDialog
            open={open}
            onOpenChange={onOpenChange}
            title={t('Count & correct')}
            description={t(
                'Count what is really in the warehouse and type it here. The app changes its number to match.',
            )}
            action={WarehouseController.storeAdjustment.form()}
            submitLabel={t('Save count')}
        >
            {(errors) => <CountFields balances={balances} errors={errors} />}
        </FormDialog>
    );
}

function CountFields({
    balances,
    errors,
}: {
    balances: Record<PoultryType, number>;
    errors: Errors;
}) {
    const { auth } = usePage().props;
    const [type, setType] = useState<PoultryType>('broiler');
    const [counted, setCounted] = useState<number | null>(null);

    const current = balances[type];
    const difference =
        counted === null ? null : Math.round((counted - current) * 100) / 100;

    return (
        <>
            <Field label={t('What did you count?')} error={errors.poultry_type}>
                <TypePicker
                    name="poultry_type"
                    value={type}
                    onChange={(next) => {
                        setType(next);
                        setCounted(null);
                    }}
                />
            </Field>

            <div className="flex items-center justify-between gap-3 rounded-xl bg-muted px-4 py-3">
                <span className="text-sm font-semibold text-muted-foreground">
                    {t('The app says')}
                </span>
                <span
                    className={cn(
                        'text-lg font-bold tabular-nums',
                        current < 0 && 'text-status-critical-text',
                    )}
                >
                    {formatQtyLong(type, current)}
                </span>
            </div>

            <Field
                label={t('How much is really there?')}
                htmlFor="count-counted"
                error={errors.counted ?? errors.unit}
            >
                <QuantityInput
                    key={type}
                    id="count-counted"
                    type={type}
                    name="counted"
                    inKg
                    autoFocus
                    onChange={setCounted}
                />
                {difference !== null && (
                    <Difference type={type} difference={difference} />
                )}
            </Field>

            <Field
                label={t('Why is it different?')}
                htmlFor="count-reason"
                error={errors.reason}
            >
                <Textarea
                    id="count-reason"
                    name="reason"
                    required
                    minLength={3}
                    maxLength={500}
                    rows={2}
                    placeholder={t('e.g. Counted the shed this morning')}
                />
            </Field>

            <p className="flex items-start gap-2 rounded-xl border border-dashed px-3 py-2.5 text-xs font-medium text-muted-foreground">
                <UserRound
                    className="mt-0.5 size-4 shrink-0"
                    aria-hidden="true"
                />
                <span>
                    {t(
                        'Your name (:name) and the reason are saved with this change.',
                        { name: auth.user.name },
                    )}
                </span>
            </p>
        </>
    );
}

/** The live "you counted more / less than the app says" line. */
function Difference({
    type,
    difference,
}: {
    type: PoultryType;
    difference: number;
}) {
    if (difference === 0) {
        return (
            <p className="flex items-center gap-1.5 text-sm font-semibold text-muted-foreground">
                <Equal className="size-4" aria-hidden="true" />
                {t('Same as the app. Nothing will change.')}
            </p>
        );
    }

    const more = difference > 0;
    const Icon = more ? TrendingUp : TrendingDown;

    return (
        <p
            className={cn(
                'flex items-center gap-1.5 text-sm font-bold',
                more ? 'text-status-good-text' : 'text-status-critical-text',
            )}
        >
            <Icon className="size-4" aria-hidden="true" />
            {more
                ? t(':difference more than the app says. It will be added.', {
                      difference: formatQty(type, difference),
                  })
                : t(
                      ':difference less than the app says. It will be taken off.',
                      { difference: formatQty(type, -difference) },
                  )}
        </p>
    );
}

/* ------------------------------------------------------------------ */
/* A driver did not bring it back: record it as a loss                 */
/* ------------------------------------------------------------------ */

export function SettleLossDialog({
    row,
    onClose,
}: {
    row: UnsettledStock | null;
    onClose: () => void;
}) {
    return (
        <FormDialog
            open={row !== null}
            onOpenChange={(open) => !open && onClose()}
            title={t('Record as loss?')}
            description={row ? row.trip.label : ''}
            action={row ? WarehouseController.settle.form(row.trip.id) : null}
            submitLabel={t('Record as loss')}
            destructive
            formKey={row ? `${row.trip.id}-${row.poultry_type}` : undefined}
        >
            {(errors) =>
                row && (
                    <>
                        <input
                            type="hidden"
                            name="poultry_type"
                            value={row.poultry_type}
                        />
                        <input type="hidden" name="action" value="loss" />

                        <div className="flex flex-wrap items-center gap-3 rounded-xl bg-muted px-4 py-3">
                            <TypeBadge type={row.poultry_type} />
                            <span className="text-lg font-bold tabular-nums">
                                {formatQtyLong(row.poultry_type, row.quantity)}
                            </span>
                            <span className="text-sm text-muted-foreground">
                                {t(
                                    'will be written off. It did not come back.',
                                )}
                            </span>
                        </div>

                        <Field
                            label={t('What happened?')}
                            htmlFor="settle-note"
                            optional
                            error={errors.note}
                        >
                            <Textarea
                                id="settle-note"
                                name="note"
                                rows={2}
                                maxLength={500}
                                autoFocus
                                placeholder={t('e.g. Weight loss on the road')}
                            />
                        </Field>
                    </>
                )
            }
        </FormDialog>
    );
}
