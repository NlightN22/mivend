import type { ProformaInvoiceStatus } from '@mivend/plugin-acquiring';

import type { ProformaInvoiceSource, ProformaInvoiceTemplateData } from './proforma-invoice-data';
import { renderProformaInvoiceHtml } from './proforma-invoice-template';
import { buildProformaOfferData, renderProformaOfferHtml } from './proforma-offer-template';

export type PrintFormCode = 'invoice' | 'offer';

export interface PrintForm {
    code: PrintFormCode;
    // Object-store key suffix after the document uuid; the invoice keeps the original key.
    storageSuffix: string;
    // The proforma invoice status the form can be printed for; a document without one prints the invoice only.
    isAvailable(status: ProformaInvoiceStatus | null): boolean;
    render(source: ProformaInvoiceSource, data: ProformaInvoiceTemplateData): string;
}

export const PRINT_FORMS: readonly PrintForm[] = [
    {
        code: 'invoice',
        storageSuffix: '',
        isAvailable: () => true,
        render: (_source, data) => renderProformaInvoiceHtml(data),
    },
    {
        code: 'offer',
        storageSuffix: '.offer',
        isAvailable: status => status !== null && status !== 'cancelled',
        render: (source, data) => renderProformaOfferHtml(buildProformaOfferData(source, data)),
    },
];

export function findPrintForm(code: string): PrintForm | null {
    return PRINT_FORMS.find(form => form.code === code) ?? null;
}

export function availablePrintForms(status: ProformaInvoiceStatus | null): PrintForm[] {
    return PRINT_FORMS.filter(form => form.isAvailable(status));
}
