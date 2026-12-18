import { CalendarDays } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { addDays, formatDayLong } from '@/lib/format';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** Big "Today" / "Tomorrow" buttons, and a calendar for any other day. */
export function DayPicker({
    id,
    value,
    today,
    max,
    onChange,
}: {
    id: string;
    value: string;
    today: string;
    max: string;
    onChange: (date: string) => void;
}) {
    const tomorrow = addDays(today, 1);
    const quick = [
        { date: today, label: t('Today') },
        { date: tomorrow, label: t('Tomorrow') },
    ];
    const isOther = value !== today && value !== tomorrow;

    return (
        <div className="grid gap-2">
            <div className="grid grid-cols-3 gap-2">
                {quick.map((day) => (
                    <button
                        key={day.date}
                        type="button"
                        onClick={() => onChange(day.date)}
                        aria-pressed={value === day.date}
                        className={cn(
                            'h-12 rounded-xl border text-sm font-bold transition-colors',
                            value === day.date
                                ? 'border-primary bg-primary text-primary-foreground'
                                : 'bg-card hover:bg-muted',
                        )}
                    >
                        {day.label}
                    </button>
                ))}
                <label
                    className={cn(
                        'relative flex h-12 cursor-pointer items-center justify-center gap-1.5 rounded-xl border text-sm font-bold transition-colors',
                        isOther
                            ? 'border-primary bg-primary text-primary-foreground'
                            : 'bg-card hover:bg-muted',
                    )}
                >
                    <CalendarDays className="size-4" aria-hidden="true" />
                    {t('Other day')}
                    <Input
                        id={id}
                        type="date"
                        min={today}
                        max={max}
                        value={value}
                        onChange={(e) =>
                            e.target.value && onChange(e.target.value)
                        }
                        onClick={(e) => e.currentTarget.showPicker?.()}
                        className="absolute inset-0 h-full cursor-pointer opacity-0"
                    />
                </label>
            </div>
            <p className="text-sm font-semibold text-muted-foreground">
                {formatDayLong(value)}
            </p>
        </div>
    );
}
