import { describe, expect, it } from 'vitest';
import {
    buildProformaInvoiceTemplateData,
    type ProformaInvoiceSource,
} from '../../pdf/proforma-invoice-template';
import type { PartyInput } from '../../pdf/proforma-invoice-data';
import { PRINT_FORMS, availablePrintForms, findPrintForm } from '../../pdf/print-forms';
import type { CompleteOrganizationRequisites } from '../../entities/organization-requisites.entity';

const source = (over: Partial<ProformaInvoiceSource> = {}): ProformaInvoiceSource => ({
    documentNumber: '1000042-01',
    issueDate: new Date('2026-10-12T10:00:00.000Z'),
    currencyCode: 'RUB',
    totalAmount: 20000,
    dueDate: new Date('2026-10-15T10:00:00.000Z'),
    version: 1,
    kind: 'order-placed',
    salesInvoiceNumber: null,
    hasNewerVersion: false,
    lines: [
        {
            quantity: 2,
            unitPriceWithTax: 10000,
            linePriceWithTax: 20000,
            discounts: [],
            taxRate: 20,
            taxCategoryName: 'VAT20',
            taxAmount: 3333,
            unitName: 'шт.',
            productVariant: { name: 'Motor Oil 5W-30', sku: 'MOT-5W30-1L' },
        },
    ],
    ...over,
});

const requisites = {
    legalName: 'Example Supplier LLC',
    legalAddress: '1 Demo Ave',
    inn: '0000000000',
    kpp: '000000000',
    bankName: 'Example Bank',
    bankAccount: '00000000000000000000',
    bankBik: '000000000',
    correspondentAccount: '11111111111111111111',
    signatoryName: 'Head Person',
    signatoryTitle: 'Director',
    signatories: null,
} as unknown as CompleteOrganizationRequisites;

const buyer: PartyInput = { name: 'Buyer LLC', inn: null, kpp: null, address: null, phone: null };

function print(code: 'invoice' | 'offer', src = source()): string {
    const form = findPrintForm(code)!;
    return form.render(src, buildProformaInvoiceTemplateData(src, requisites, buyer));
}

describe('offer print form', () => {
    it('titles the offer with the invoice number and issue date and shows the valid-until line', () => {
        const html = print('offer');
        expect(html).toContain('Коммерческое предложение № 1000042-01 от 12 октября 2026 г.');
        expect(html).toContain('Действительно до 15 октября 2026 г.');
        expect(html).not.toContain('Счет на оплату');
        expect(html).not.toContain('Срок оплаты');
    });

    it('prints no payment QR, payment notice or bank block', () => {
        const html = print('offer');
        expect(html).not.toContain('<svg');
        expect(html).not.toContain('Оплата данного счета');
        expect(html).not.toContain('Отсканируйте');
        expect(html).not.toContain('Example Bank');
        expect(html).not.toContain('БИК');
        expect(print('invoice')).toContain('Example Bank');
    });

    it('prints the two standard lines under the table', () => {
        const html = print('offer');
        const tableEnd = html.indexOf('</table>', html.indexOf('class="items"'));
        expect(html.indexOf('Цены указаны с учетом НДС.')).toBeGreaterThan(tableEnd);
        expect(html.indexOf('Срок поставки уточняется.')).toBeGreaterThan(tableEnd);
    });

    it('reuses the invoice rows, totals, VAT, amount in words and signer', () => {
        const html = print('offer');
        for (const text of [
            'MOT-5W30-1L',
            'Итого:',
            'В том числе НДС 20%:',
            '33,33',
            'Двести рублей 00 копеек',
            'Head Person',
            'Example Supplier LLC',
            'Buyer LLC',
        ]) {
            expect(html).toContain(text);
        }
    });

    it('says nothing is payable: no payment wording anywhere, invoice unchanged', () => {
        expect(print('offer')).not.toContain('к оплате');
        expect(print('offer')).not.toContain('Всего к оплате');
        expect(print('invoice')).toContain('Всего к оплате:');
    });

    it('omits the valid-until line without a due date and prints the version above 1', () => {
        const html = print('offer', source({ dueDate: null, version: 2 }));
        expect(html).not.toContain('Действительно до');
        expect(html).toContain('Версия 2');
    });

    it('prints only the neutral note for a superseded version', () => {
        expect(print('offer', source({ hasNewerVersion: true }))).toContain(
            'Есть более новая версия',
        );
        expect(print('offer')).not.toContain('Есть более новая версия');
    });
});

describe('print form registry', () => {
    it('lists invoice and offer with distinct storage suffixes, the invoice keeping the original key', () => {
        expect(PRINT_FORMS.map(f => [f.code, f.storageSuffix])).toEqual([
            ['invoice', ''],
            ['offer', '.offer'],
        ]);
    });

    it('gives no offer for a withdrawn or cancelled proforma invoice and none without one', () => {
        const codes = (status: Parameters<typeof availablePrintForms>[0]): string[] =>
            availablePrintForms(status).map(f => f.code);
        expect(codes('issued')).toEqual(['invoice', 'offer']);
        expect(codes('superseded')).toEqual(['invoice', 'offer']);
        expect(codes('cancelled')).toEqual(['invoice']);
        expect(codes(null)).toEqual(['invoice']);
        expect(findPrintForm('letter')).toBeNull();
    });
});
