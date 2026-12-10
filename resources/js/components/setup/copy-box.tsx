import { Check, Copy } from 'lucide-react';
import { t } from '@/lib/i18n';
import { cn } from '@/lib/utils';

/**
 * A dark box holding a piece of text to copy (a message template, a header).
 * The whole box is the button: tap it and the text is on the clipboard.
 *
 * `copied` and `onCopy` come from one `useClipboard()` in the parent, so only
 * the box that was tapped last shows "Copied".
 */
export function CopyBox({
    text,
    copied,
    onCopy,
    className,
}: {
    text: string;
    copied: boolean;
    onCopy: (text: string) => void;
    className?: string;
}) {
    return (
        <button
            type="button"
            onClick={() => onCopy(text)}
            aria-label={t('Copy :text', { text })}
            className={cn(
                'flex min-h-12 w-full items-center justify-between gap-3 rounded-xl bg-brand-navy px-4 py-2.5 text-start transition-colors hover:bg-brand-navy/90 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none dark:bg-secondary dark:hover:bg-secondary/80',
                className,
            )}
        >
            <code className="min-w-0 font-mono text-[15px] font-bold break-words whitespace-pre-wrap text-white">
                {text}
            </code>
            <span
                className={cn(
                    'flex shrink-0 items-center gap-1 text-xs font-semibold',
                    copied ? 'text-[#3ddc84]' : 'text-white/70',
                )}
            >
                {copied ? (
                    <Check className="size-4" aria-hidden="true" />
                ) : (
                    <Copy className="size-4" aria-hidden="true" />
                )}
                {copied ? t('Copied') : t('Copy')}
            </span>
        </button>
    );
}
