import { describe, expect, it } from 'vitest';

import { admin, staffToken } from '../harness/actors';
import { STAFF, type ActorKey } from '../seed/fixture-plan';

const FILTERS = [
    { key: 'all' },
    { key: 'paid', filter: { state: { eq: 'PaymentSettled' } } },
    { key: 'cancelled', filter: { state: { eq: 'Cancelled' } } },
    { key: 'no-match', filter: { code: { eq: 'no-such-order' } } },
];
const COUNTS = `query($filters: [OrderCountFilterInput!]!) {
    visibleOrdersCounts(filters: $filters) { key count } }`;
const LIST = `query($filter: OrderListFilter) { visibleOrders(list: { take: 0, filter: $filter }) { totalItems } }`;

const countsOf = async (token: string): Promise<Record<string, number>> => {
    const r = await admin<{ visibleOrdersCounts: { key: string; count: number }[] }>(
        token,
        COUNTS,
        { filters: FILTERS },
    );
    expect(r.errors).toEqual([]);
    return Object.fromEntries(r.data!.visibleOrdersCounts.map(c => [c.key, c.count]));
};

const listedTotal = async (token: string, filter?: object): Promise<number> => {
    const r = await admin<{ visibleOrders: { totalItems: number } }>(token, LIST, { filter });
    expect(r.errors).toEqual([]);
    return r.data!.visibleOrders.totalItems;
};

describe('visibleOrdersCounts follows the caller order scope', () => {
    it.each(STAFF.map(s => s.key))(
        'every count for %s equals the total of the scoped list with the same filter',
        async (key: ActorKey) => {
            const token = await staffToken(key);
            const counts = await countsOf(token);
            for (const { key: chip, filter } of FILTERS) {
                expect(counts[chip], chip).toBe(await listedTotal(token, filter));
            }
            expect(counts['no-match']).toBe(0);
        },
    );

    it('a scoped caller counts fewer orders than the superadmin, an all-scope one the same', async () => {
        const superadmin = (await countsOf(await staffToken('superadmin'))).all;
        const counts = await Promise.all(STAFF.map(async s => countsOf(await staffToken(s.key))));
        expect(counts.some(c => c.all < superadmin)).toBe(true);
        expect(Math.max(...counts.map(c => c.all))).toBe(superadmin);
    });

    it('is refused without a staff session', async () => {
        const r = await admin(undefined as unknown as string, COUNTS, { filters: FILTERS });
        expect(r.errors?.length).toBeGreaterThan(0);
    });
});
