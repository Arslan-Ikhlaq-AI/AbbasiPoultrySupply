import { Fragment } from 'react';
import type { ReactNode } from 'react';

/**
 * One translated sentence that has **bold**, `code` or a [link] inside it, so
 * translators can move those parts to wherever their language needs them.
 */
export function RichText({
    text,
    link,
}: {
    text: string;
    link?: (label: string) => ReactNode;
}) {
    return (
        <>
            {text.split(/(\*\*.+?\*\*|`.+?`|\[.+?\])/).map((part, i) => {
                const inner = part.slice(1, -1);

                if (part.startsWith('**')) {
                    return <b key={i}>{part.slice(2, -2)}</b>;
                }

                if (part.startsWith('`')) {
                    return (
                        <code key={i} dir="ltr">
                            {inner}
                        </code>
                    );
                }

                if (part.startsWith('[') && link) {
                    return <Fragment key={i}>{link(inner)}</Fragment>;
                }

                return <Fragment key={i}>{part}</Fragment>;
            })}
        </>
    );
}
