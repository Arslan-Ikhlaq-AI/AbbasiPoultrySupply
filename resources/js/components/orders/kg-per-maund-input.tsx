import { Input } from '@/components/ui/input';
import { t } from '@/lib/i18n';
import {
    DELIVERY_KG_PER_MAUND,
    MAX_DELIVERY_KG,
    MIN_DELIVERY_KG,
} from '@/lib/poultry';
import { cn } from '@/lib/utils';

/** The weights the office gives most; any other can be typed. */
const COMMON = [37, 37.5, 38, 39];

/** What is typed as a number, or null when it is empty or not a weight we allow. */
export function kgPerMaund(text: string): number | null {
    const value = Number(text);

    return /^\d+(\.\d{0,2})?$/.test(text.trim()) &&
        value >= MIN_DELIVERY_KG &&
        value <= MAX_DELIVERY_KG
        ? value
        : null;
}

/**
 * How many kg of broiler a customer gets for one maund: tap 37, 37.5, 38 or 39,
 * or type another. Submits as `name`.
 */
export function KgPerMaundInput({
    id,
    name,
    value,
    onChange,
    className,
}: {
    id?: string;
    name: string;
    value: string;
    onChange: (value: string) => void;
    className?: string;
}) {
    return (
        <div className={cn('flex flex-wrap items-center gap-2', className)}>
            <div
                role="group"
                aria-label={t('Kg per maund')}
                className="flex h-11 shrink-0 overflow-hidden rounded-xl border bg-card text-sm font-bold"
            >
                {COMMON.map((kg) => (
                    <button
                        key={kg}
                        type="button"
                        aria-pressed={Number(value) === kg}
                        onClick={() => onChange(String(kg))}
                        className={cn(
                            'min-w-13 px-3 tabular-nums transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50',
                            Number(value) === kg
                                ? 'bg-brand-orange text-white'
                                : 'text-muted-foreground hover:text-foreground',
                        )}
                    >
                        {kg}
                    </button>
                ))}
            </div>
            <div className="relative w-28">
                <Input
                    id={id}
                    name={name}
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min={MIN_DELIVERY_KG}
                    max={MAX_DELIVERY_KG}
                    value={value}
                    onChange={(e) => onChange(e.target.value)}
                    placeholder={String(DELIVERY_KG_PER_MAUND)}
                    aria-label={t('Kg per maund')}
                    className="h-11 [appearance:textfield] rounded-xl pe-9 text-base font-bold tabular-nums [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <span className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-muted-foreground">
                    {t('kg')}
                </span>
            </div>
        </div>
    );
}
