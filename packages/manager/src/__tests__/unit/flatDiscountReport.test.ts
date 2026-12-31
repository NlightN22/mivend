import { describe, it, expect } from 'vitest';
import {
    BLANK_FLAT_DISCOUNT_FILTERS,
    toFlatDiscountOptions,
    type FlatDiscountPartner,
} from '../../api/flatDiscountReport';
import { toFlatDiscountRows } from '../../components/discounts/flatDiscountRows';

type Line = FlatDiscountPartner['lines'][number];
const line = (over: Partial<Line> = {}): Line => ({
    setupId: '1',
    documentNumber: '9100',
    source: 'erp-setup',
    counterpartyId: '7',
    counterpartyName: 'Customer A',
    percent: 7.5,
    validFrom: '2026-01-01T00:00:00.000Z',
    allProducts: true,
    lastOrderAt: null,
    ...over,
});

const partner = (over: Partial<FlatDiscountPartner> = {}): FlatDiscountPartner => ({
    partnerId: '3',
    partnerNumber: '1001',
    partnerName: 'Alpha Group',
    counterpartyCount: 1,
    discountCount: 1,
    maxPercent: 7.5,
    lastOrderAt: null,
    lines: [line()],
    ...over,
});

describe('toFlatDiscountRows', () => {
    it('puts the partner row first and its counterparties underneath', () => {
        const rows = toFlatDiscountRows([
            partner({
                lines: [line(), line({ setupId: '2', counterpartyId: '8' })],
                discountCount: 2,
            }),
        ]);
        expect(rows.map(r => r.kind)).toEqual(['partner', 'line', 'line']);
        expect(rows[0]).toMatchObject({ name: 'Alpha Group', partnerId: '3' });
        expect(rows[1]).toMatchObject({ name: 'Customer A', percent: '7.5%' });
        expect(new Set(rows.map(r => r.id)).size).toBe(3);
    });

    it('names a partnerless group and marks lines the server cut off', () => {
        const rows = toFlatDiscountRows([
            partner({ partnerId: null, partnerName: null, discountCount: 3 }),
        ]);
        expect(rows[0].partnerId).toBeNull();
        expect(rows[0].name).not.toBe('');
        expect(rows).toHaveLength(3);
        expect(rows[2].id).toBe('m:none');
    });
});

describe('toFlatDiscountOptions', () => {
    it('pages and searches without a filter by default', () => {
        expect(
            toFlatDiscountOptions({ ...BLANK_FLAT_DISCOUNT_FILTERS, search: 'alpha' }, 3, 10),
        ).toEqual({
            skip: 20,
            take: 10,
            search: 'alpha',
            filter: undefined,
        });
    });
});
