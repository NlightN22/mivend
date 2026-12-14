import { describe, expect, it } from 'vitest';

import { planHolderChange, type HolderChainRecord } from '../../positions/holder-rules';

const TODAY = '2026-12-14';
const record = (over: Partial<HolderChainRecord> = {}): HolderChainRecord => ({
    id: 1,
    administratorId: '10',
    validFrom: '2026-12-01',
    validTo: null,
    ...over,
});
const code = (fn: () => unknown): string | null => {
    try {
        fn();
    } catch (e) {
        return (e as { extensions: { code: string } }).extensions.code;
    }
    return null;
};

describe('planHolderChange', () => {
    it('opens the first holder without closing anything', () => {
        expect(planHolderChange([], '10', TODAY, TODAY)).toEqual({
            deleteId: null,
            closeId: null,
            closeAt: null,
            insert: { administratorId: '10', validFrom: TODAY },
        });
    });

    it('closes the open record at the date and opens the next one', () => {
        expect(planHolderChange([record()], '11', '2026-12-20', TODAY)).toEqual({
            deleteId: null,
            closeId: 1,
            closeAt: '2026-12-20',
            insert: { administratorId: '11', validFrom: '2026-12-20' },
        });
    });

    it('corrects a record that started the same day', () => {
        const plan = planHolderChange([record({ validFrom: TODAY })], '11', TODAY, TODAY);
        expect(plan).toMatchObject({ deleteId: 1, closeId: null });
        expect(plan.insert?.administratorId).toBe('11');
    });

    it('vacates by closing the open record and inserting nothing', () => {
        expect(planHolderChange([record()], null, '2026-12-20', TODAY)).toEqual({
            deleteId: null,
            closeId: 1,
            closeAt: '2026-12-20',
            insert: null,
        });
    });

    it('refuses the same holder, an already vacant position and bad dates', () => {
        expect(code(() => planHolderChange([record()], '10', TODAY, TODAY))).toBe(
            'TERRITORY_POSITION_HOLDER_UNCHANGED',
        );
        expect(code(() => planHolderChange([], null, TODAY, TODAY))).toBe(
            'TERRITORY_POSITION_NOT_HELD',
        );
        expect(code(() => planHolderChange([], '10', '2026-12-01', TODAY))).toBe(
            'TERRITORY_POSITION_DATE_INVALID',
        );
        expect(
            code(() =>
                planHolderChange([record({ validTo: '2026-12-20' })], '11', '2026-12-16', TODAY),
            ),
        ).toBe('TERRITORY_POSITION_DATE_INVALID');
    });
});
