import { describe, expect, it } from 'vitest';

import {
    byUnits,
    intersectWindows,
    partnerTable,
    unitErpId,
    unitKey,
    unitMembership,
    unitPartner,
} from '../../partner-unit';

const P1 = '00000000-0000-4000-8000-000000000001';
const P2 = '00000000-0000-4000-8000-000000000002';

describe('partner units', () => {
    it('splits a unit key into its partner and its counterparty ERP id', () => {
        const unit = unitKey(P1, 'erp/with|chars');
        expect(unitPartner(unit)).toBe(P1);
        expect(unitErpId(unit)).toBe('erp/with|chars');
    });

    it('intersects dated windows, an open end meeting a closed one', () => {
        expect(
            intersectWindows(
                [{ from: '2026-01-01', to: null }],
                [
                    { from: '2026-03-01', to: '2026-05-01' },
                    { from: '2026-07-01', to: null },
                ],
            ),
        ).toEqual([
            { from: '2026-03-01', to: '2026-05-01' },
            { from: '2026-07-01', to: null },
        ]);
        expect(
            intersectWindows(
                [{ from: '2026-01-01', to: '2026-02-01' }],
                [{ from: '2026-02-01', to: null }],
            ),
        ).toEqual([]);
    });

    it('gives a unit the link days alone, or the link days the partner holds the territory', () => {
        const links = [
            { partnerUuid: P1, erpId: 'c1', from: '2026-01-01', to: '2026-12-15' },
            { partnerUuid: P2, erpId: 'c1', from: '2026-12-15', to: null },
        ];
        const alone = unitMembership(links, null);
        expect(alone.get(unitKey(P1, 'c1'))).toEqual([{ from: '2026-01-01', to: '2026-12-15' }]);
        const held = unitMembership(
            links,
            new Map([
                [P1, [{ from: '2026-12-01', to: null }]],
                [P2, [{ from: '2026-12-20', to: null }]],
            ]),
        );
        expect(held.get(unitKey(P1, 'c1'))).toEqual([{ from: '2026-12-01', to: '2026-12-15' }]);
        expect(held.get(unitKey(P2, 'c1'))).toEqual([{ from: '2026-12-20', to: null }]);
    });

    it('merges links that touch and gives a partner that holds nothing no days', () => {
        const links = [
            { partnerUuid: P1, erpId: 'c1', from: '2026-01-01', to: '2026-06-01' },
            { partnerUuid: P1, erpId: 'c1', from: '2026-06-01', to: null },
        ];
        expect(unitMembership(links, null).get(unitKey(P1, 'c1'))).toEqual([
            { from: '2026-01-01', to: null },
        ]);
        expect(unitMembership(links, new Map()).get(unitKey(P1, 'c1'))).toEqual([]);
    });

    it('adds the units of a partner up and keeps the completeness of the answer', () => {
        const table = partnerTable({
            values: new Map([
                [unitKey(P1, 'c1'), 10],
                [unitKey(P1, 'c2'), 5],
                [unitKey(P2, 'c1'), 7],
            ]),
            complete: false,
            currency: 'RUB',
        });
        expect([...(table?.values ?? [])]).toEqual([
            [P1, 15],
            [P2, 7],
        ]);
        expect(table?.complete).toBe(false);
        expect(partnerTable(null)).toBeNull();
    });

    it('re-keys an answer by counterparty to the units asked for, one counterparty under two partners', () => {
        const answer = { values: new Map([['c1', 31]]), complete: true, currency: 'RUB' };
        const units = [unitKey(P1, 'c1'), unitKey(P2, 'c1'), unitKey(P1, 'c9')];
        expect([...byUnits(answer, units).values]).toEqual([
            [unitKey(P1, 'c1'), 31],
            [unitKey(P2, 'c1'), 31],
        ]);
    });
});
