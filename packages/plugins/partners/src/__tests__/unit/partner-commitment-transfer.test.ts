import { describe, expect, it } from 'vitest';

import { lineageLinks } from '../../commitment/partner-commitment-lineage';
import { overlapsOf } from '../../commitment/partner-commitment-overlap';
import type { PartnerCounterparty } from '../../entities/partner-counterparty.entity';

const link = (
    counterpartyId: number,
    validFrom: string,
    validTo: string | null,
): PartnerCounterparty => ({ counterpartyId, validFrom, validTo }) as PartnerCounterparty;
const spans = (rows: PartnerCounterparty[]): unknown[][] =>
    rows.map(r => [r.counterpartyId, r.validFrom, r.validTo]);

describe('lineageLinks', () => {
    it('counts each holder only while it held the commitment', () => {
        const result = lineageLinks(
            [
                { partnerId: 1, until: '2027-03-01' },
                { partnerId: 2, until: '2027-06-01' },
            ],
            [
                [link(10, '2027-01-01', '2027-03-01')],
                [link(10, '2027-03-01', '2027-06-01'), link(20, '2026-01-01', '2027-06-01')],
                [link(10, '2027-06-01', null), link(30, '2026-01-01', '2027-02-01')],
            ],
        );
        expect(spans(result)).toEqual([
            [10, '2027-01-01', '2027-03-01'],
            [10, '2027-03-01', '2027-06-01'],
            [20, '2027-03-01', '2027-06-01'],
            [10, '2027-06-01', null],
        ]);
    });

    it('is the partner links unchanged without a merge', () => {
        expect(spans(lineageLinks([], [[link(10, '2027-01-01', null)]]))).toEqual([
            [10, '2027-01-01', null],
        ]);
    });
});

describe('overlapsOf', () => {
    const row = (number: string, over: object = {}): Parameters<typeof overlapsOf>[0] => ({
        number,
        status: 'effective',
        kind: 'amount',
        currency: 'RUB',
        scope: 'contract',
        brandManufacturerId: null,
        productCategoryId: null,
        validFrom: '2027-01-01',
        validTo: '2027-06-30',
        ...over,
    });

    it('flags only effective commitments for the same scope and an overlapping period', () => {
        const all = [
            row('1'),
            row('2', { validFrom: '2027-06-30', validTo: '2027-12-31' }),
            row('3', { validFrom: '2027-07-01', validTo: '2027-12-31' }),
            row('4', { status: 'draft' }),
            row('5', { currency: 'USD' }),
            row('6', { scope: 'brand', brandManufacturerId: 'brand-1' }),
        ];
        expect(overlapsOf(all[0], all)).toEqual(['2']);
        expect(overlapsOf(all[3], all)).toEqual([]);
    });
});
