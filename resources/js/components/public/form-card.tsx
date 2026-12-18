import type { ReactNode } from 'react';

/** One step of a public form: a white card with a title. */
export function FormCard({
    title,
    hint,
    children,
}: {
    title: string;
    hint?: string;
    children: ReactNode;
}) {
    return (
        <section className="rounded-2xl border bg-card p-4 shadow-card">
            <h2 className="text-base font-bold">{title}</h2>
            {hint && (
                <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
            )}
            <div className="mt-3">{children}</div>
        </section>
    );
}

export function ErrorText({ message }: { message?: string }) {
    return message ? (
        <p className="mt-2 text-sm font-semibold text-destructive">{message}</p>
    ) : null;
}
