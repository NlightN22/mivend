import { describe, expect, it } from 'vitest';

import { planOwnerChange, type OwnerRecord } from '../../owner/partner-owner-rules';

const TODAY = '2026-12-14';
const record = (over: Partial<OwnerRecord> = {}): OwnerRecord => ({
    id: 1,
    positionId: 10,
    validFrom: '2026-12-01',
    validTo: null,
    ...over,
});
const code = (fn: () => unknown): unknown =>
    (() => {
        try {
            fn();
        } catch (e) {
            return (e as { extensions: { code: string } }).extensions.code;
        }
        return null;
    })();

describe('planOwnerChange', () => {
    it('opens the first assignment without closing anything', () => {
        expect(planOwnerChange([], 10, TODAY, TODAY)).toEqual({
            deleteId: null,
            closeId: null,
            closeAt: null,
            insert: { positionId: 10, validFrom: TODAY },
        });
    });

    it('closes the open record at the date and opens the next one', () => {
        expect(planOwnerChange([record()], 11, '2026-12-20', TODAY)).toEqual({
            deleteId: null,
            closeId: 1,
            closeAt: '2026-12-20',
            insert: { positionId: 11, validFrom: '2026-12-20' },
        });
    });

    it('replaces a record that started on the same day instead of making an empty period', () => {
        const plan = planOwnerChange([record({ validFrom: TODAY })], 11, TODAY, TODAY);
        expect(plan).toMatchObject({ deleteId: 1, closeId: null });
        expect(plan.insert).toEqual({ positionId: 11, validFrom: TODAY });
    });

    it('clears by closing the open record, and refuses to clear nothing', () => {
        expect(planOwnerChange([record()], null, TODAY, TODAY)).toMatchObject({
            closeId: 1,
            closeAt: TODAY,
            insert: null,
        });
        expect(code(() => planOwnerChange([], null, TODAY, TODAY))).toBe(
            'PARTNER_OWNER_NOT_ASSIGNED',
        );
        expect(
            code(() => planOwnerChange([record({ validTo: '2026-12-02' })], null, TODAY, TODAY)),
        ).toBe('PARTNER_OWNER_NOT_ASSIGNED');
    });

    it('refuses the same position, a past day and a day inside an existing period', () => {
        expect(code(() => planOwnerChange([record()], 10, TODAY, TODAY))).toBe(
            'PARTNER_OWNER_UNCHANGED',
        );
        expect(code(() => planOwnerChange([], 10, '2026-12-13', TODAY))).toBe(
            'PARTNER_OWNER_DATE_INVALID',
        );
        expect(
            code(() => planOwnerChange([record({ validFrom: '2026-12-16' })], 11, TODAY, TODAY)),
        ).toBe('PARTNER_OWNER_DATE_INVALID');
        expect(
            code(() =>
                planOwnerChange([record({ validTo: '2026-12-20' })], 11, '2026-12-18', TODAY),
            ),
        ).toBe('PARTNER_OWNER_DATE_INVALID');
    });

    it('opens a new assignment after a closed one ends', () => {
        expect(
            planOwnerChange([record({ validTo: '2026-12-10' })], 11, TODAY, TODAY),
        ).toMatchObject({
            closeId: null,
            insert: { positionId: 11, validFrom: TODAY },
        });
    });
});
