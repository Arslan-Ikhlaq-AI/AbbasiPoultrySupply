import { Check, ChevronRight } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/** done: finished · now: the step to do next · later: nothing to do here yet. */
export type StepState = 'done' | 'now' | 'later';

export type PlanStep = {
    number: number;
    title: string;
    /** A few words under the title: "2 waiting", "1 of 3 collected". */
    hint: string;
    icon: LucideIcon;
    state: StepState;
};

/** The big number of a step: a green tick when done, orange when it is next. */
function StepNumber({
    number,
    state,
    className,
}: {
    number: number;
    state: StepState;
    className?: string;
}) {
    return (
        <span
            className={cn(
                'flex shrink-0 items-center justify-center rounded-full font-bold tabular-nums',
                state === 'done' && 'bg-status-good text-white',
                state === 'now' &&
                    'bg-brand-orange text-white ring-4 ring-brand-orange/25',
                state === 'later' && 'bg-muted text-muted-foreground',
                className,
            )}
        >
            {state === 'done' ? (
                <Check className="size-[55%]" strokeWidth={3} />
            ) : (
                number
            )}
        </span>
    );
}

/**
 * The three steps of the plan in one row: where the day stands at a glance.
 * Each one jumps to its part of the page.
 */
export function StepStrip({ steps }: { steps: PlanStep[] }) {
    return (
        <nav
            aria-label={t('Steps of the plan')}
            className="grid grid-cols-3 gap-2 rounded-2xl border bg-card p-2 shadow-card sm:gap-3 sm:p-3"
        >
            {steps.map((step, i) => (
                <a
                    key={step.number}
                    href={`#step-${step.number}`}
                    aria-current={step.state === 'now' ? 'step' : undefined}
                    className={cn(
                        'relative flex min-w-0 flex-col items-center gap-2 rounded-xl px-2 py-3 text-center transition-colors hover:bg-muted/60 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none sm:flex-row sm:gap-3 sm:px-4 sm:text-start',
                        step.state === 'now' && 'bg-brand-orange/[0.08]',
                        step.state === 'done' && 'bg-status-good/[0.07]',
                    )}
                >
                    <StepNumber
                        number={step.number}
                        state={step.state}
                        className="size-11 text-xl sm:size-12"
                    />
                    <span className="min-w-0 sm:flex-1">
                        <span className="flex items-center justify-center gap-1.5 text-base leading-tight font-bold sm:justify-start sm:text-lg">
                            <step.icon
                                className="hidden size-5 shrink-0 text-muted-foreground sm:block"
                                aria-hidden="true"
                            />
                            {step.title}
                        </span>
                        <span
                            className={cn(
                                'mt-0.5 block truncate text-xs font-semibold sm:text-sm',
                                step.state === 'done'
                                    ? 'text-status-good-text'
                                    : step.state === 'now'
                                      ? 'text-brand-orange'
                                      : 'text-muted-foreground',
                            )}
                        >
                            {step.hint}
                        </span>
                    </span>
                    {i < steps.length - 1 && (
                        <ChevronRight
                            className="absolute -end-3 top-1/2 z-10 hidden size-5 -translate-y-1/2 text-muted-foreground/50 sm:block rtl:rotate-180"
                            aria-hidden="true"
                        />
                    )}
                </a>
            ))}
        </nav>
    );
}

/** One step of the plan as a card: big number, title, then what to do in it. */
export function StepSection({
    step,
    description,
    action,
    children,
}: {
    step: PlanStep;
    /** One short line saying what happens in this step. */
    description: string;
    /** A button in the heading, e.g. "Fill the plan for me". */
    action?: ReactNode;
    children: ReactNode;
}) {
    return (
        <section
            id={`step-${step.number}`}
            className={cn(
                'scroll-mt-24 rounded-2xl border-2 bg-card shadow-card',
                step.state === 'now' && 'border-brand-orange/60',
                step.state === 'done' && 'border-status-good/40',
                step.state === 'later' && 'border-border',
            )}
        >
            <header className="flex flex-wrap items-center gap-3 px-4 pt-4 sm:gap-4 sm:px-6 sm:pt-5">
                <StepNumber
                    number={step.number}
                    state={step.state}
                    className="size-12 text-2xl sm:size-14"
                />
                <div className="min-w-0 flex-1">
                    <h2 className="flex items-center gap-2 text-xl font-bold sm:text-2xl">
                        <step.icon
                            className="size-6 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                        />
                        {step.title}
                    </h2>
                    <p className="mt-0.5 text-sm font-medium text-muted-foreground">
                        {description}
                    </p>
                </div>
                {action}
            </header>
            <div className="grid grid-cols-[minmax(0,1fr)] gap-3 p-4 sm:p-6 sm:pt-5">
                {children}
            </div>
        </section>
    );
}

/** A line inside a step when there is nothing to do in it: done, or not yet. */
export function StepNote({
    tone,
    icon: Icon,
    children,
    action,
}: {
    tone: 'good' | 'muted';
    icon: LucideIcon;
    children: ReactNode;
    action?: ReactNode;
}) {
    return (
        <div
            className={cn(
                'flex flex-wrap items-center gap-3 rounded-xl px-4 py-3.5 text-base font-semibold',
                tone === 'good'
                    ? 'bg-status-good/10 text-status-good-text'
                    : 'bg-muted/60 text-muted-foreground',
            )}
        >
            <Icon className="size-6 shrink-0" aria-hidden="true" />
            <span className="min-w-44 flex-1">{children}</span>
            {action}
        </div>
    );
}
