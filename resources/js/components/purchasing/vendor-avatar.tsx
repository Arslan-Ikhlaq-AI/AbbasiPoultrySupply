import { Store } from 'lucide-react';
import { useInitials } from '@/hooks/use-initials';
import { cn } from '@/lib/utils';

/** The vendor's initials on a soft blue circle (a shop icon while there is no name yet). */
export function VendorAvatar({
    name,
    className,
}: {
    name: string;
    className?: string;
}) {
    const getInitials = useInitials();
    // Letters and digits only, so "Haji Rafiq (Broker)" gives "HB", not "H(".
    const initials = getInitials(name.replace(/[^\p{L}\p{N}\s]/gu, ''));

    return (
        <span
            aria-hidden="true"
            className={cn(
                'flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-sm font-bold text-primary ring-1 ring-primary/15',
                className,
            )}
        >
            {initials || <Store className="size-[45%]" />}
        </span>
    );
}
