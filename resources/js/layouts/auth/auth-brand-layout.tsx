import { Link, usePage } from '@inertiajs/react';
import { Drumstick, ShieldCheck, Truck } from 'lucide-react';
import { LanguageSwitch } from '@/components/language-switch';
import { ThemeToggle } from '@/components/theme-toggle';
import { t } from '@/lib/i18n';
import { home } from '@/routes';
import type { AuthLayoutProps } from '@/types';

const highlights = [
    {
        icon: Drumstick,
        title: t('Farm-fresh supply'),
        text: t('Live and dressed poultry, sourced daily.'),
    },
    {
        icon: Truck,
        title: t('On-time delivery'),
        text: t('Every vehicle tracked to the doorstep.'),
    },
    {
        icon: ShieldCheck,
        title: t('Secure access'),
        text: t('Two-factor login and passkeys built in.'),
    },
];

/** Orange and gold "speed streaks" that echo the swooshes in the logo. */
function SpeedStreaks() {
    return (
        <svg
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full"
            viewBox="0 0 800 900"
            preserveAspectRatio="xMidYMid slice"
            fill="none"
        >
            <defs>
                <linearGradient id="streak" x1="0" x2="1" y1="0" y2="0">
                    <stop offset="0" stopColor="#f67412" stopOpacity="0" />
                    <stop offset="0.55" stopColor="#f67412" stopOpacity="0.9" />
                    <stop offset="1" stopColor="#f5b014" />
                </linearGradient>
                <linearGradient id="streak-soft" x1="0" x2="1" y1="0" y2="0">
                    <stop offset="0" stopColor="#f5b014" stopOpacity="0" />
                    <stop offset="1" stopColor="#f5b014" stopOpacity="0.6" />
                </linearGradient>
            </defs>
            <path
                d="M-40 760 C 180 700, 420 720, 860 600"
                stroke="url(#streak)"
                strokeWidth="5"
                strokeLinecap="round"
                opacity="0.55"
            />
            <path
                d="M-40 800 C 220 750, 460 770, 860 650"
                stroke="url(#streak-soft)"
                strokeWidth="2"
                strokeLinecap="round"
                opacity="0.6"
            />
            <path
                d="M-60 120 C 200 60, 480 90, 860 20"
                stroke="url(#streak-soft)"
                strokeWidth="2"
                strokeLinecap="round"
                opacity="0.35"
            />
        </svg>
    );
}

export default function AuthBrandLayout({
    children,
    title,
    description,
}: AuthLayoutProps) {
    const { name } = usePage().props;
    const year = new Date().getFullYear();

    return (
        <div className="grid min-h-svh bg-card lg:grid-cols-[1.05fr_1fr]">
            {/* Brand panel (desktop) */}
            <aside className="relative hidden overflow-hidden bg-brand-navy-deep text-white lg:flex">
                <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_15%_10%,rgba(246,116,18,0.20),transparent_70%),radial-gradient(70%_60%_at_90%_95%,rgba(42,86,184,0.45),transparent_70%)]" />
                <div className="absolute inset-0 bg-[radial-gradient(rgba(255,255,255,0.08)_1px,transparent_1px)] [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)] [background-size:22px_22px]" />
                <SpeedStreaks />

                <div className="relative z-10 flex w-full flex-col justify-between p-10 xl:p-14">
                    <div className="flex items-center gap-3 text-xs font-semibold tracking-[0.2em] text-white/60 uppercase">
                        <span className="h-px w-8 bg-brand-gold" />
                        {t('Wholesale poultry & delivery')}
                    </div>

                    <div className="mx-auto flex w-full max-w-xl flex-col items-center text-center">
                        <div className="relative">
                            <div className="absolute inset-6 rounded-full bg-brand-blue/40 blur-3xl" />
                            <img
                                src="/images/logo.png"
                                alt={name}
                                className="relative w-full max-w-[420px] drop-shadow-[0_18px_40px_rgba(0,0,0,0.45)]"
                            />
                        </div>
                        <h2 className="mt-8 text-3xl leading-tight font-bold text-balance xl:text-4xl">
                            {t('Fresh poultry,')}{' '}
                            <span className="bg-gradient-to-r from-brand-orange to-brand-gold bg-clip-text text-transparent">
                                {t('delivered on time.')}
                            </span>
                        </h2>
                        <p className="mt-4 max-w-md text-sm leading-relaxed text-white/70 xl:text-base">
                            {t(
                                'Orders, deliveries and stock for your poultry supply business, in one place.',
                            )}
                        </p>
                    </div>

                    <div className="space-y-8">
                        <ul className="grid grid-cols-3 gap-4">
                            {highlights.map(({ icon: Icon, title, text }) => (
                                <li
                                    key={title}
                                    className="rounded-xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-sm"
                                >
                                    <span className="mb-3 flex size-9 items-center justify-center rounded-lg bg-gradient-to-br from-brand-orange to-brand-gold text-brand-navy-deep">
                                        <Icon className="size-4.5" />
                                    </span>
                                    <p className="text-sm font-semibold">
                                        {title}
                                    </p>
                                    <p className="mt-1 text-xs leading-relaxed text-white/60">
                                        {text}
                                    </p>
                                </li>
                            ))}
                        </ul>
                        <p className="text-xs text-white/40">
                            {t('© :year :name. All rights reserved.', {
                                year,
                                name,
                            })}
                        </p>
                    </div>
                </div>
            </aside>

            {/* Form panel */}
            <main className="relative flex flex-col">
                <div className="h-1.5 w-full bg-gradient-to-r from-brand-navy via-brand-orange to-brand-gold lg:hidden" />
                <div className="flex items-center justify-end gap-2 px-6 pt-5 sm:gap-3 sm:px-8">
                    <LanguageSwitch />
                    <ThemeToggle />
                </div>
                <div className="flex flex-1 items-center justify-center px-6 py-10 sm:px-12">
                    <div className="w-full max-w-[400px]">
                        <Link
                            href={home()}
                            className="mx-auto mb-10 block w-52 lg:hidden"
                        >
                            <img src="/images/logo.png" alt={name} />
                        </Link>

                        <div className="mb-8">
                            <span className="mb-5 block h-1 w-10 rounded-full bg-gradient-to-r from-brand-orange to-brand-gold" />
                            <h1 className="text-2xl font-bold sm:text-[1.75rem]">
                                {title}
                            </h1>
                            {description && (
                                <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                                    {description}
                                </p>
                            )}
                        </div>

                        {/* Shared sizing for every auth form (login, register, reset, ...) */}
                        <div className="[&_[data-slot=button]]:h-11 [&_[data-slot=button]]:rounded-lg [&_[data-slot=button]]:font-semibold [&_[data-slot=input]]:h-11 [&_[data-slot=input]]:rounded-lg [&_[data-slot=label]]:font-semibold">
                            {children}
                        </div>
                    </div>
                </div>
                <p className="px-6 pb-6 text-center text-xs text-muted-foreground lg:hidden">
                    {t('© :year :name. All rights reserved.', { year, name })}
                </p>
            </main>
        </div>
    );
}
