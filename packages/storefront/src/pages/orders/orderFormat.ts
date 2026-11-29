import { formatDateTime } from '../../i18n/format';

export { formatMoney as formatAmount } from '../proforma-invoices/formatMoney';

export function formatDate(iso: string): string {
    return formatDateTime(iso);
}

export function orderDisplayNumber(order: {
    code: string;
    customFields?: {
        isExternal?: boolean | null;
        erpRegistrationDocumentNumber?: string | null;
    } | null;
}): string {
    const erpNumber = order.customFields?.erpRegistrationDocumentNumber;
    return order.customFields?.isExternal === true && erpNumber ? erpNumber : order.code;
}
