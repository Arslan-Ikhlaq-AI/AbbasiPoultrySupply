import { t } from '@/lib/i18n';
import type { Option } from '@/types/app';

/** How money is paid, in the forms. Used when the page does not get the list from the server. */
export const PAY_METHODS: Option[] = [
    { value: 'cash', label: t('Cash') },
    { value: 'easypaisa', label: t('Easypaisa') },
    { value: 'jazzcash', label: t('JazzCash') },
    { value: 'bank', label: t('Bank transfer') },
    { value: 'cheque', label: t('Cheque') },
];

/**
 * The list without the old "JazzCash / Easypaisa": it stays in the filters for
 * payments saved before the two were separate, but nobody picks it anymore.
 */
export const payable = (methods: Option[]): Option[] =>
    methods.filter((m) => m.value !== 'online');
