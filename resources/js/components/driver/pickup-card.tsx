import {
    CheckCircle2,
    MapPin,
    Navigation,
    PackageCheck,
    Pencil,
    Phone,
    Warehouse,
} from 'lucide-react';
import { TypeBadge } from '@/components/app';
import { ContactButtons } from '@/components/driver/contact-buttons';
import {
    FinishGuaranteeButton,
    GuaranteePill,
    guaranteeText,
} from '@/components/purchasing/guarantee';
import { Button } from '@/components/ui/button';
import { t } from '@/lib/i18n';
import { formatQtyLong } from '@/lib/poultry';
import type { Farm, Pickup } from '@/types/app';

const action =
    'flex h-12 min-w-0 flex-1 items-center justify-center gap-2 rounded-xl border bg-card px-3 text-base font-bold transition-colors hover:bg-muted focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none';

/** Where the vendor or broker sent us: the farm, how to get there and who to call. */
function FarmBox({ farm }: { farm: Farm }) {
    return (
        <div className="grid gap-2.5 rounded-xl border border-brand-orange/25 bg-brand-orange/[0.06] p-3.5">
            <p className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-brand-orange uppercase">
                <Warehouse className="size-4" aria-hidden="true" />
                {t('Collect from this farm')}
            </p>
            {farm.name && (
                <p className="text-lg leading-tight font-bold">{farm.name}</p>
            )}
            {farm.address && (
                <p className="flex items-start gap-1.5 text-base text-muted-foreground">
                    <MapPin
                        className="mt-0.5 size-5 shrink-0"
                        aria-hidden="true"
                    />
                    {farm.address}
                </p>
            )}
            {(farm.address || farm.phone) && (
                <div className="flex gap-2">
                    {farm.address && (
                        <a
                            href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(
                                [farm.name, farm.address]
                                    .filter(Boolean)
                                    .join(', '),
                            )}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className={action}
                        >
                            <Navigation
                                className="size-5 shrink-0"
                                aria-hidden="true"
                            />
                            {t('Directions')}
                        </a>
                    )}
                    {farm.phone && (
                        <a
                            href={`tel:${/^\d+$/.test(farm.phone) ? '+' : ''}${farm.phone}`}
                            className={action}
                        >
                            <Phone
                                className="size-5 shrink-0"
                                aria-hidden="true"
                            />
                            {t('Call farm')}
                            <span className="sr-only">
                                {' '}
                                {farm.phone_display}
                            </span>
                        </a>
                    )}
                </div>
            )}
        </div>
    );
}

/** One vendor to collect from. */
export function PickupCard({
    pickup,
    onCollect,
    onGuarantee,
}: {
    pickup: Pickup;
    onCollect: () => void;
    /** Taken on guarantee: say what was delivered and where the rest went. */
    onGuarantee: () => void;
}) {
    const done = pickup.status === 'collected';

    return (
        <article className="grid gap-3 rounded-2xl border bg-card p-4">
            <div className="min-w-0">
                <h3 className="text-xl leading-tight font-bold">
                    {pickup.vendor.name}
                </h3>
                {pickup.vendor.location && (
                    <p className="mt-1 flex items-start gap-1.5 text-base text-muted-foreground">
                        <MapPin
                            className="mt-0.5 size-5 shrink-0"
                            aria-hidden="true"
                        />
                        {pickup.vendor.location}
                    </p>
                )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
                <TypeBadge
                    type={pickup.poultry_type}
                    className="px-3 py-1.5 text-sm"
                />
                <span className="text-2xl font-bold tabular-nums">
                    {formatQtyLong(pickup.poultry_type, pickup.quantity)}
                </span>
                {pickup.on_guarantee && <GuaranteePill />}
            </div>

            {pickup.farm && <FarmBox farm={pickup.farm} />}

            {pickup.note && (
                <p className="text-base text-muted-foreground italic">
                    {pickup.note}
                </p>
            )}

            {done ? (
                <>
                    <p className="flex min-h-14 items-center gap-2.5 rounded-xl bg-status-good/12 px-4 py-2 text-lg font-bold text-status-good-text">
                        <CheckCircle2
                            className="size-6 shrink-0"
                            aria-hidden="true"
                        />
                        {t('Collected :collected_quantity', {
                            collected_quantity: formatQtyLong(
                                pickup.poultry_type,
                                pickup.collected_quantity ?? pickup.quantity,
                            ),
                        })}
                    </p>
                    {pickup.guarantee?.finished && (
                        <>
                            <p className="text-base font-semibold text-muted-foreground tabular-nums">
                                {guaranteeText(pickup)}
                            </p>
                            <Button
                                variant="outline"
                                onClick={onGuarantee}
                                className="h-12 w-full rounded-xl text-base font-bold"
                            >
                                <Pencil className="size-5" />
                                {t('Correct the guarantee')}
                            </Button>
                        </>
                    )}
                    {pickup.guarantee?.finished === false && (
                        <>
                            <p className="text-base text-muted-foreground">
                                {t(
                                    'When the selling is done, write what was delivered and what happened to the rest.',
                                )}
                            </p>
                            <FinishGuaranteeButton
                                onClick={onGuarantee}
                                className="h-14 w-full text-lg"
                            />
                        </>
                    )}
                </>
            ) : (
                <>
                    <ContactButtons
                        phone={pickup.vendor.phone}
                        name={pickup.vendor.name}
                    />
                    <Button
                        onClick={onCollect}
                        className="h-14 w-full rounded-xl bg-status-good text-lg font-bold text-white hover:bg-status-good/90"
                    >
                        <PackageCheck className="size-6" />
                        {t('Collected')}
                    </Button>
                </>
            )}
        </article>
    );
}
