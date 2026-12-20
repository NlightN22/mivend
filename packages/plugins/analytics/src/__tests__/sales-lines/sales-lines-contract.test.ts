import * as protobuf from 'protobufjs';
import { describe, expect, it } from 'vitest';

import { TIMESTAMP_PROTO } from '../../order-analytics/order-metrics.proto';
import { decimalToUnits } from '../../sales-lines/sales-lines-decimal';
import { SALES_LINES_PROTO } from '../../sales-lines/sales-lines.proto';

const fieldIds = (message: string): Record<string, number> => {
    const root = new protobuf.Root();
    protobuf.parse(TIMESTAMP_PROTO, root);
    protobuf.parse(SALES_LINES_PROTO, root);
    const type = root.lookupType(`analytics.v1.${message}`);
    return Object.fromEntries(Object.values(type.fields).map(f => [f.name, f.id]));
};

describe('analytics contract v0.33.0 consumer copy of sales_lines', () => {
    it('carries the request and line fields', () => {
        expect(fieldIds('ListSalesLinesRequest')).toEqual({
            from: 1,
            to: 2,
            counterpartySets: 3,
            productIds: 4,
            manufacturerIds: 5,
            productCategoryIds: 6,
            organizationIds: 7,
            documentIds: 8,
            pageSize: 9,
            pageToken: 10,
        });
        expect(fieldIds('SalesLine')).toEqual({
            setId: 1,
            documentId: 2,
            documentType: 3,
            documentNumber: 4,
            documentDate: 5,
            baseDocumentId: 6,
            productId: 7,
            currency: 8,
            quantity: 9,
            quantityUnknown: 10,
            amount: 11,
            amountUnknown: 12,
            weightKg: 13,
            weightUnknown: 14,
            volumeLiters: 15,
            volumeUnknown: 16,
        });
        expect(fieldIds('ListSalesLinesResponse')).toEqual({
            lines: 1,
            nextPageToken: 2,
            historyStart: 3,
            dataAsOf: 4,
        });
    });
});

describe('decimalToUnits', () => {
    it('reads signed decimals exactly and refuses anything else', () => {
        expect(decimalToUnits('-12.50', 2)).toBe(-1250);
        expect(decimalToUnits('3', 2)).toBe(300);
        expect(decimalToUnits('0.125', 3)).toBe(125);
        expect(decimalToUnits('1.255', 2)).toBeNull();
        expect(decimalToUnits('', 2)).toBeNull();
        expect(decimalToUnits('1e3', 2)).toBeNull();
    });
});
