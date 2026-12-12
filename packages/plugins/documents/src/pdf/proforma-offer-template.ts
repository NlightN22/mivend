import { dateInWords } from './russian-words';
import type { ProformaInvoiceSource, ProformaInvoiceTemplateData } from './proforma-invoice-data';
import { esc, renderItems, renderTotals, STYLES } from './proforma-invoice-template';

export const OFFER_STANDARD_LINES = [
    'Цены указаны с учетом НДС.',
    'Срок поставки уточняется.',
] as const;

export interface ProformaOfferData extends ProformaInvoiceTemplateData {
    standardLines: readonly string[];
}

// Payment-only parts of the invoice data (bank, QR, notice) are carried but never printed.
export function buildProformaOfferData(
    source: ProformaInvoiceSource,
    invoice: ProformaInvoiceTemplateData,
): ProformaOfferData {
    return {
        ...invoice,
        title: `Коммерческое предложение № ${source.documentNumber} от ${dateInWords(source.issueDate)}`,
        dueLine: source.dueDate ? `Действительно до ${dateInWords(source.dueDate)}` : null,
        purposeLine: null,
        standardLines: OFFER_STANDARD_LINES,
    };
}

export function renderProformaOfferHtml(data: ProformaOfferData): string {
    const party = (role: string, line: string): string =>
        `<tr><td class="role">${role}</td><td class="who">${esc(line)}</td></tr>`;
    return `<!doctype html>
    <html lang="ru">
    <head><meta charset="utf-8" /><style>${STYLES}</style></head>
    <body>
        <h1>${esc(data.title)}</h1>
        ${data.dueLine ? `<p class="due">${esc(data.dueLine)}</p>` : ''}
        ${data.versionLabel ? `<p class="version">${esc(data.versionLabel)}</p>` : ''}
        ${data.newerVersionNote ? `<p class="newer">${esc(data.newerVersionNote)}</p>` : ''}
        <table class="parties">
            ${party('Поставщик:', data.supplier)}
            ${party('Покупатель:', data.buyer)}
        </table>
        ${renderItems(data.rows, data.showDiscount)}
        ${data.standardLines.map(line => `<p class="due">${esc(line)}</p>`).join('')}
        ${renderTotals(data, null)}
    </body>
    </html>`;
}
