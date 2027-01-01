import {
    ArrowDownToLine,
    ArrowUpFromLine,
    CheckCircle2,
    Phone,
    X,
} from 'lucide-react';
import { useState } from 'react';
import AssignmentController from '@/actions/App/Http/Controllers/AssignmentController';
import {
    Field,
    FormDialog,
    Pill,
    PostButton,
    QuantityInput,
    TypeBadge,
} from '@/components/app';
import { TripSelect } from '@/components/fleet/trip-select';
import { Button } from '@/components/ui/button';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { t } from '@/lib/i18n';
import { formatDeliveryQty, formatQty, POULTRY_TYPES } from '@/lib/poultry';
import type { PoultryType } from '@/lib/poultry';
import type { Order, Trip, TripTransfer } from '@/types/app';
import type { RouteFormDefinition } from '@/wayfinder';

const quantityText = (transfer: TripTransfer) =>
    formatDeliveryQty(
        transfer.poultry_type,
        transfer.moved_quantity ?? transfer.quantity,
        transfer.order?.kg_per_maund ?? undefined,
    );

/** "Take 4 maund from Bilal · LEA-1" or "Give 4 maund to Ali · LEA-2". */
export function transferText(transfer: TripTransfer, tripId: number): string {
    const taking = transfer.to.trip_id === tripId;
    const other = taking ? transfer.from : transfer.to;
    const values = {
        quantity: quantityText(transfer),
        name: `${other.driver} · ${other.plate_number}`,
    };

    if (transfer.status === 'done') {
        return taking
            ? t('Took :quantity from :name', values)
            : t('Gave :quantity to :name', values);
    }

    return taking
        ? t('Take :quantity from :name', values)
        : t('Give :quantity to :name', values);
}

/** On the office's trip card: one pickup from (or for) another vehicle. */
export function TransferRow({
    transfer,
    tripId,
    onReceive,
}: {
    transfer: TripTransfer;
    tripId: number;
    onReceive: () => void;
}) {
    const taking = transfer.to.trip_id === tripId;
    const Icon = taking ? ArrowDownToLine : ArrowUpFromLine;
    const pending = transfer.status === 'pending';

    return (
        <li className="flex flex-wrap items-start gap-x-3 gap-y-2 px-4 py-3 sm:px-5">
            <Icon
                className="mt-0.5 size-5 shrink-0 text-brand-blue dark:text-blue-300"
                aria-hidden="true"
            />
            <div className="min-w-0 flex-1 basis-48">
                <p className="font-semibold">
                    {transferText(transfer, tripId)}
                </p>
                <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <TypeBadge type={transfer.poultry_type} />
                    {transfer.order &&
                        t('for :name, order :number', {
                            name: transfer.order.customer,
                            number: transfer.order.number,
                        })}
                    {transfer.note}
                </p>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
                <Pill tone={pending ? 'warning' : 'good'}>
                    {pending ? t('Not taken yet') : t('Taken over')}
                </Pill>
                {pending && taking && (
                    <Button
                        variant="outline"
                        onClick={onReceive}
                        className="h-10 rounded-lg px-2.5 text-xs font-semibold"
                    >
                        <CheckCircle2 />
                        {t('Taken over')}
                    </Button>
                )}
                <PostButton
                    action={AssignmentController.cancelTransfer.form(
                        transfer.id,
                    )}
                    variant="ghost"
                    className="h-10 rounded-lg px-2.5 text-xs font-semibold text-muted-foreground"
                    title={
                        pending
                            ? t('It is not needed any more')
                            : t('The birds go back to the first vehicle')
                    }
                >
                    <X />
                    {pending ? t('Cancel') : t('Undo')}
                </PostButton>
            </div>
        </li>
    );
}

/** How much was really taken from the other vehicle. For the office and the driver. */
export function ReceiveTransferDialog({
    transfer,
    action,
    onClose,
}: {
    /** null = closed. */
    transfer: TripTransfer | null;
    action: (id: number) => RouteFormDefinition<'post'>;
    onClose: () => void;
}) {
    return (
        <FormDialog
            open={transfer !== null}
            onOpenChange={(open) => !open && onClose()}
            title={t('How much was taken over?')}
            description={
                transfer
                    ? t(':from → :to', {
                          from: `${transfer.from.driver} · ${transfer.from.plate_number}`,
                          to: `${transfer.to.driver} · ${transfer.to.plate_number}`,
                      })
                    : ''
            }
            action={transfer ? action(transfer.id) : null}
            formKey={transfer?.id}
        >
            {(errors) =>
                transfer && (
                    <>
                        <input
                            type="hidden"
                            name="poultry_type"
                            value={transfer.poultry_type}
                        />
                        <p className="flex flex-wrap items-center gap-2 text-base font-semibold">
                            <TypeBadge type={transfer.poultry_type} />
                            {t('Planned: :quantity', {
                                quantity: quantityText(transfer),
                            })}
                        </p>
                        <Field
                            label={t('Taken over')}
                            htmlFor="transfer-quantity"
                            error={
                                errors.quantity ?? errors.weight ?? errors.unit
                            }
                        >
                            <QuantityInput
                                id="transfer-quantity"
                                type={transfer.poultry_type}
                                defaultValue={transfer.quantity}
                                delivery
                                autoFocus
                            />
                        </Field>
                    </>
                )
            }
        </FormDialog>
    );
}

export type TakeFrom = {
    trip: Trip;
    orders: Order[];
    /** Kg that are too much for the vehicle. */
    quantity: number | null;
    orderId: number | null;
};

/** The office tells a driver to take birds from another vehicle on the road. */
export function TakeFromDialog({
    take,
    trips,
    room,
    onClose,
}: {
    /** null = closed. */
    take: TakeFrom | null;
    trips: Trip[];
    /** What each trip has to spare, in kg (null = not known). */
    room: (trip: Trip) => number | null;
    onClose: () => void;
}) {
    return (
        <FormDialog
            open={take !== null}
            onOpenChange={(open) => !open && onClose()}
            title={t('Take birds from another vehicle')}
            description={
                take
                    ? t('For :name. Both drivers see it on their phone.', {
                          name: take.trip.driver.name,
                      })
                    : ''
            }
            action={
                take
                    ? AssignmentController.storeTransfer.form(take.trip.id)
                    : null
            }
            formKey={take?.trip.id}
        >
            {(errors) =>
                take && (
                    <TakeFromFields
                        take={take}
                        trips={trips}
                        room={room}
                        errors={errors}
                    />
                )
            }
        </FormDialog>
    );
}

function TakeFromFields({
    take,
    trips,
    room,
    errors,
}: {
    take: TakeFrom;
    trips: Trip[];
    room: (trip: Trip) => number | null;
    errors: Record<string, string>;
}) {
    const [type, setType] = useState<PoultryType>('broiler');

    return (
        <>
            <Field
                label={t('From which vehicle?')}
                htmlFor="take-from"
                error={errors.from_trip_id}
            >
                <TripSelect
                    id="take-from"
                    name="from_trip_id"
                    // Drivers on the same vehicle hand it over instead.
                    trips={trips.filter(
                        (o) => o.vehicle.id !== take.trip.vehicle.id,
                    )}
                    hint={(trip) => {
                        const spare = room(trip);

                        return spare === null
                            ? null
                            : spare > 0
                              ? t(':quantity to spare', {
                                    quantity: formatQty('broiler', spare),
                                })
                              : t('full');
                    }}
                />
            </Field>
            <Field label={t('Type')} error={errors.poultry_type}>
                <input type="hidden" name="poultry_type" value={type} />
                <Select
                    value={type}
                    onValueChange={(value) => setType(value as PoultryType)}
                >
                    <SelectTrigger className="h-12 w-full">
                        <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                        {POULTRY_TYPES.map((p) => (
                            <SelectItem key={p.value} value={p.value}>
                                {p.label}
                            </SelectItem>
                        ))}
                    </SelectContent>
                </Select>
            </Field>
            <Field
                label={t('How much?')}
                htmlFor="take-quantity"
                error={errors.quantity}
            >
                <QuantityInput
                    key={type}
                    id="take-quantity"
                    type={type}
                    defaultValue={type === 'broiler' ? take.quantity : null}
                    delivery
                />
            </Field>
            <OrderChoice take={take} error={errors.order_id} />
        </>
    );
}

function OrderChoice({ take, error }: { take: TakeFrom; error?: string }) {
    const [value, setValue] = useState(String(take.orderId ?? 'none'));

    return (
        <Field
            label={t('For which delivery?')}
            error={error}
            hint={t('The driver has to have it before this customer.')}
        >
            <input
                type="hidden"
                name="order_id"
                value={value === 'none' ? '' : value}
            />
            <Select value={value} onValueChange={setValue}>
                <SelectTrigger className="h-12 w-full">
                    <SelectValue />
                </SelectTrigger>
                <SelectContent>
                    <SelectItem value="none">{t('Any delivery')}</SelectItem>
                    {take.orders.map((order) => (
                        <SelectItem key={order.id} value={String(order.id)}>
                            {`${order.customer?.name ?? ''} ${order.number}`}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </Field>
    );
}

/** On the driver's own screen: take birds from, or give them to, another driver. */
export function DriverTransferCard({
    transfer,
    tripId,
    onReceive,
}: {
    transfer: TripTransfer;
    tripId: number;
    onReceive: () => void;
}) {
    const taking = transfer.to.trip_id === tripId;
    const other = taking ? transfer.from : transfer.to;
    const Icon = taking ? ArrowDownToLine : ArrowUpFromLine;

    if (transfer.status === 'done') {
        return (
            <p className="flex items-center gap-3 rounded-2xl border bg-card px-4 py-3 text-base font-semibold">
                <CheckCircle2
                    className="size-6 shrink-0 text-status-good-text"
                    aria-hidden="true"
                />
                {transferText(transfer, tripId)}
            </p>
        );
    }

    return (
        <article className="grid gap-3 rounded-2xl border-2 border-brand-blue bg-card p-4">
            <div className="flex items-start gap-3">
                <span className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-blue text-white">
                    <Icon className="size-6" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="text-xl leading-tight font-bold">
                        {transferText(transfer, tripId)}
                    </p>
                    {transfer.order && (
                        <p className="mt-1 text-base text-muted-foreground">
                            {t('for :name, order :number', {
                                name: transfer.order.customer,
                                number: transfer.order.number,
                            })}
                        </p>
                    )}
                    {transfer.note && (
                        <p className="text-base italic">{transfer.note}</p>
                    )}
                </div>
                <a
                    href={`tel:+${other.phone}`}
                    className="flex size-12 shrink-0 items-center justify-center rounded-xl border"
                    aria-label={t('Call :name', { name: other.driver })}
                >
                    <Phone className="size-5" aria-hidden="true" />
                </a>
            </div>
            {taking ? (
                <Button
                    onClick={onReceive}
                    className="h-14 w-full rounded-xl text-lg font-bold"
                >
                    <CheckCircle2 className="size-6" />
                    {t('I have taken it')}
                </Button>
            ) : (
                <p className="text-base text-muted-foreground">
                    {t(
                        'The other driver writes down how much they took. Then it comes off your vehicle.',
                    )}
                </p>
            )}
        </article>
    );
}
