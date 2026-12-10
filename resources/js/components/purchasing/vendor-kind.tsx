import { Handshake, Store } from 'lucide-react';
import { Pill } from '@/components/app';
import { t } from '@/lib/i18n';

/** "Vendor" (a farm we buy from) or "Broker" (a middleman). */
export function VendorKindPill({
    kind,
    brokerOnly = false,
}: {
    kind: string | undefined;
    /** Only show the label for brokers (in lists where most rows are vendors). */
    brokerOnly?: boolean;
}) {
    if (kind === 'broker') {
        return (
            <Pill tone="info" icon={Handshake}>
                {t('Broker')}
            </Pill>
        );
    }

    if (brokerOnly) {
        return null;
    }

    return (
        <Pill tone="muted" icon={Store}>
            {t('Vendor')}
        </Pill>
    );
}
