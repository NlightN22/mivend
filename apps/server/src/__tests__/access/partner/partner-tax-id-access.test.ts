import { describe, expect, it } from 'vitest';

import { DENIED, admin, staffToken } from '../harness/actors';

const WORKLIST = `{ counterpartiesWithoutTaxId(take: 50) { totalItems items { counterpartyId erpId reason } } }`;

type Worklist = {
    counterpartiesWithoutTaxId: { totalItems: number; items: { counterpartyId: string }[] };
};

// Read-only and creates nothing; the seed holds no invalid tax id, so the scope proof is the real-Postgres int test.
describe('counterparties without a valid tax id', () => {
    it('a role without ReadPartners is refused', async () => {
        const result = await admin(await staffToken('operator-a'), WORKLIST);
        expect(result.errors.join()).toMatch(DENIED);
    });

    it('every ReadPartners holder gets a list inside the scope of the whole-company reader', async () => {
        const ids = async (
            key: 'manager-a' | 'manager-b' | 'head-a' | 'director' | 'superadmin',
        ) => {
            const result = await admin<Worklist>(await staffToken(key), WORKLIST);
            expect(result.errors).toEqual([]);
            return new Set(
                result.data!.counterpartiesWithoutTaxId.items.map(i => i.counterpartyId),
            );
        };
        const all = await ids('director');
        expect(await ids('superadmin')).toEqual(all);
        for (const key of ['manager-a', 'manager-b', 'head-a'] as const)
            for (const id of await ids(key)) expect(all.has(id)).toBe(true);
    });
});
