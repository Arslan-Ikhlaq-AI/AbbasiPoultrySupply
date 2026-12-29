/** "2026-12-19" -> "19-12-2026", as in the PDFs. */
const day = (date: string) => date.slice(0, 10).split('-').reverse().join('-');

/**
 * The date of the report on every printed page: large and pale across the
 * middle, and small at the bottom. A fixed element repeats on every page.
 * The PDFs do the same in views/pdf/footer.blade.php.
 */
export function PrintDate({ from, to = from }: { from: string; to?: string }) {
    const text = from === to ? day(from) : `${day(from)} – ${day(to)}`;

    return (
        <>
            <style>{`@media print { @page { @bottom-center { content: "${text}"; font: bold 9pt sans-serif; color: #0b1530; } } }`}</style>
            <div
                aria-hidden="true"
                className="pointer-events-none fixed inset-0 z-50 hidden items-center justify-center print:flex"
            >
                <span
                    dir="ltr"
                    className={`-rotate-45 font-bold whitespace-nowrap text-black opacity-[0.07] ${from === to ? 'text-8xl' : 'text-6xl'}`}
                >
                    {text}
                </span>
            </div>
        </>
    );
}
