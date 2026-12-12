import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import type { CounterpartyKey } from '../seed/fixture-plan';
import { freeFromSeedPartner, restoreToSeedPartner } from './free-seed-counterparty';

const CREATE = `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }`;
const SIMILAR = `query($f: SimilarNamePartnerFilterParameter) { similarNamePartners(filter: $f, take: 50) { totalItems items { id groupSize taxIds counterpartyCount } } }`;

type Similar = {
    similarNamePartners: {
        totalItems: number;
        items: { id: string; groupSize: number; taxIds: string[]; counterpartyCount: number }[];
    };
};

const PROBE = { name: { contains: 'similar probe' } };
const made: string[] = [];
const ids: Record<string, string> = {};

async function partner(
    token: string,
    key: CounterpartyKey,
    name: string,
    owner: 'manager-a' | 'manager-b',
): Promise<void> {
    await freeFromSeedPartner(token, [key]);
    const created = await admin<{ createPartner: { id: string } }>(token, CREATE, {
        i: {
            counterpartyId: seed().counterparties[key],
            name,
            responsibleAdministratorId: seed().admins[owner],
        },
    });
    expect(created.errors).toEqual([]);
    ids[name] = created.data!.createPartner.id;
    made.push(ids[name]);
}

const N1 = 'Alpha similar probe';
const N2 = 'OOO Alpha similar probe';
const N3 = 'Similar probe alpha LLC';

const listed = async (
    key: 'manager-a' | 'manager-b' | 'head-a' | 'director' | 'superadmin',
): Promise<Similar['similarNamePartners']> => {
    const result = await admin<Similar>(await staffToken(key), SIMILAR, { f: PROBE });
    expect(result.errors, key).toEqual([]);
    return result.data!.similarNamePartners;
};

describe('partners with similar names', () => {
    beforeAll(async () => {
        const director = await staffToken('director');
        await partner(director, 'a-own', N1, 'manager-a');
        await partner(director, 'a-point', N2, 'manager-a');
        await partner(director, 'b-own', N3, 'manager-b');
    });

    afterAll(async () => {
        const director = await staffToken('director');
        await restoreToSeedPartner(director, made);
    });

    it('a role without ReadPartners is refused', async () => {
        const result = await admin(await staffToken('operator-a'), SIMILAR);
        expect(result.errors.join()).toMatch(DENIED);
    });

    it('the whole-company scope sees the whole group', async () => {
        for (const key of ['director', 'superadmin'] as const) {
            const all = await listed(key);
            expect(all.items.map(i => i.id).sort(), key).toEqual(
                [ids[N1], ids[N2], ids[N3]].sort(),
            );
            for (const item of all.items) expect(item.groupSize, key).toBe(3);
        }
    });

    it('a limited scope counts the group only over the partners it reaches', async () => {
        const managerA = await listed('manager-a');
        expect(managerA.items.map(i => i.id).sort()).toEqual([ids[N1], ids[N2]].sort());
        for (const item of managerA.items) expect(item.groupSize).toBe(2);
        const managerB = await listed('manager-b');
        expect(managerB).toEqual({ totalItems: 0, items: [] });
    });

    it('no limited scope sees more than the whole-company reader', async () => {
        const all = new Map((await listed('director')).items.map(i => [i.id, i]));
        for (const key of ['manager-a', 'manager-b', 'head-a'] as const) {
            for (const item of (await listed(key)).items) {
                const whole = all.get(item.id);
                expect(whole, key).toBeDefined();
                expect(item.groupSize, key).toBeLessThanOrEqual(whole!.groupSize);
                expect(item.counterpartyCount, key).toBeLessThanOrEqual(whole!.counterpartyCount);
                for (const taxId of item.taxIds) expect(whole!.taxIds, key).toContain(taxId);
            }
        }
    });

    it('a filter only narrows what the caller already sees', async () => {
        const token = await staffToken('manager-a');
        const result = await admin<Similar>(token, SIMILAR, {
            f: { ...PROBE, groupSize: { gte: 3 } },
        });
        expect(result.errors).toEqual([]);
        expect(result.data!.similarNamePartners.totalItems).toBe(0);
    });
});
