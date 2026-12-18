import { router } from '@inertiajs/react';
import { Copy, Link2, MessageCircle, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { t } from '@/lib/i18n';

/*
| Every vendor and customer has their own form link (see routes/web.php,
| "Form links"). The office sends it on WhatsApp; the vendor fills in the
| day's rate and farm, the customer places an order for the day they choose.
| No login is needed: the link itself says who they are.
*/

/** The WhatsApp text that asks a vendor for the day's rate, with their form link. */
export function vendorFormMessage(url: string): string {
    return (
        "Assalam o Alaikum! Please fill in today's rate and the farm here:\n" +
        `${url}\n\n` +
        'Or reply on WhatsApp like this:\n' +
        'BROILER 20800 MAUND\n' +
        'FARM (farm name)\n' +
        'ADDRESS (farm address)\n' +
        'CONTACT (farm phone number)'
    );
}

/** The WhatsApp text that gives a customer their order link. */
export function customerFormMessage(url: string): string {
    return (
        'Assalam o Alaikum! Place your order here and choose the delivery day:\n' +
        `${url}\n\n` +
        'Keep this link: you can use it for every order.\n' +
        'Or send it on WhatsApp like: ORDER BROILER 5 MAUND'
    );
}

export function whatsAppUrl(phone: string, message: string): string {
    return `https://wa.me/${phone}?text=${encodeURIComponent(message)}`;
}

export async function copyFormLink(url: string): Promise<void> {
    try {
        await navigator.clipboard.writeText(url);
        toast.success(t('Link copied. Paste it in WhatsApp.'));
    } catch {
        // Clipboard blocked (e.g. not https): show the link so it can be copied by hand.
        window.prompt(t('Copy this link'), url);
    }
}

/**
 * Menu items for a vendor's or customer's form link: send it on WhatsApp,
 * copy it, or make a new one (the old link stops working).
 */
export function FormLinkMenuItems({
    url,
    phone,
    message,
    resetUrl,
    sendLabel,
}: {
    url: string;
    phone: string;
    /** The WhatsApp text, with the link in it. */
    message: string;
    /** POST here to make a new link. */
    resetUrl: string;
    sendLabel: string;
}) {
    return (
        <>
            <DropdownMenuItem asChild>
                <a
                    href={whatsAppUrl(phone, message)}
                    target="_blank"
                    rel="noopener noreferrer"
                >
                    <MessageCircle />
                    {sendLabel}
                </a>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={() => void copyFormLink(url)}>
                <Copy />
                {t('Copy form link')}
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
                <a href={url} target="_blank" rel="noopener noreferrer">
                    <Link2 />
                    {t('Open form')}
                </a>
            </DropdownMenuItem>
            <DropdownMenuItem
                onSelect={() => {
                    if (
                        window.confirm(
                            t(
                                'Make a new link? The old link will stop working.',
                            ),
                        )
                    ) {
                        router.post(resetUrl, {}, { preserveScroll: true });
                    }
                }}
            >
                <RefreshCw />
                {t('Make a new link')}
            </DropdownMenuItem>
        </>
    );
}

/** "Order link" / "Rate link" button that opens the same menu. */
export function FormLinkButton({
    label,
    className,
    ...props
}: Parameters<typeof FormLinkMenuItems>[0] & {
    label: string;
    className?: string;
}) {
    return (
        <DropdownMenu>
            <DropdownMenuTrigger asChild>
                <Button variant="outline" className={className}>
                    <Link2 />
                    {label}
                </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="min-w-56">
                <FormLinkMenuItems {...props} />
            </DropdownMenuContent>
        </DropdownMenu>
    );
}
