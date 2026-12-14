import { formatDate, formatMoney } from '../../i18n/format';
import type { StatusBadgeVariant } from '@mivend/ui-kit';
import {
    PROFORMA_INVOICE_STATUS_BADGE_VARIANT,
    PROFORMA_INVOICE_STATUS_LABEL,
    type ProformaInvoiceListItem,
} from '../../api/proforma-invoices';

export type ProformaInvoiceRow = {
    id: string;
    number: string;
    version: number;
    createdAt: string;
    customer: string;
    counterpartyId: string;
    orderCode: string;
    status: string;
    statusVariant: StatusBadgeVariant;
    amount: string;
    dueDate: string;
};

export function toProformaInvoiceRows(items: ProformaInvoiceListItem[]): ProformaInvoiceRow[] {
    return items.map(item => ({
        id: item.id,
        number: item.number,
        version: item.version,
        createdAt: item.createdAt,
        customer: item.counterpartyShortName ?? '—',
        counterpartyId: item.counterpartyId,
        orderCode: item.order?.code ?? '',
        status: PROFORMA_INVOICE_STATUS_LABEL[item.displayStatus] ?? item.displayStatus,
        statusVariant: PROFORMA_INVOICE_STATUS_BADGE_VARIANT[item.displayStatus] ?? 'neutral',
        amount: formatMoney(item.amount, item.currencyCode),
        dueDate: formatDate(item.dueDate),
    }));
}
