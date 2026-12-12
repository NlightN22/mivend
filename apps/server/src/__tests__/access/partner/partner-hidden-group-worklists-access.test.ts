import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { admin, seed, staffToken } from '../harness/actors';
import type { CounterpartyKey } from '../seed/fixture-plan';
import { freeFromSeedPartner, returnToSeedPartner } from './free-seed-counterparty';
import {
    GROUP_A,
    GROUP_B,
    MANAGER,
    applyHiddenFacts,
    restoreHiddenFacts,
} from './hidden-group-fixture';

const CREATE = `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }`;
const UPDATE = `mutation($id: ID!, $i: PartnerInput!) { updatePartner(id: $id, input: $i) { id } }`;
const LINK = `mutation($p: ID!, $c: ID!) { linkPartnerCounterparty(partnerId: $p, counterpartyId: $c) { id } }`;
const UNMANAGED = `query($f: PartnerFilterParameter) { partnersWithoutManager(filter: $f, take: 50) { totalItems items { id counterpartyCount groupNames erpManagers } } }`;
const PORTAL = `query($f: CounterpartyFilterParameter) { portalUsersWithoutPartner(filter: $f, take: 50) { totalItems items { counterpartyId groupName } } }`;

type Key = 'manager-a' | 'manager-b' | 'director';
type Row = { id: string; counterpartyCount: number; groupNames: string[]; erpManagers: string[] };
type PortalRow = { counterpartyId: string; groupName: string };

const KEYS: CounterpartyKey[] = ['a-own', 'b-own', 'none'];
const made: string[] = [];
let mixed: string;
let hiddenOnly: string;

async function unmanagedPartnerOf(
    token: string,
    key: CounterpartyKey,
    name: string,
): Promise<string> {
    const created = await admin<{ createPartner: { id: string } }>(token, CREATE, {
        i: {
            counterpartyId: seed().counterparties[key],
            name,
            responsibleAdministratorId: seed().admins['manager-a'],
        },
    });
    expect(created.errors).toEqual([]);
    const id = created.data!.createPartner.id;
    made.push(id);
    const cleared = await admin(token, UPDATE, {
        id,
        i: { name, responsibleAdministratorId: null },
    });
    expect(cleared.errors).toEqual([]);
    return id;
}

async function rows(key: Key, filter?: object): Promise<Row[]> {
    const result = await admin<{ partnersWithoutManager: { items: Row[] } }>(
        await staffToken(key),
        UNMANAGED,
        { f: filter },
    );
    expect(result.errors, key).toEqual([]);
    return result.data!.partnersWithoutManager.items;
}

const inGroup = (...ids: string[]): object => ({ counterpartyName: { inGroup: ids } });
const idsOf = (list: Row[]): string[] => list.map(r => r.id).sort();

describe('partners without a manager, counterparties of other groups the caller cannot see', () => {
    beforeAll(async () => {
        const director = await staffToken('director');
        await applyHiddenFacts({});
        await freeFromSeedPartner(director, KEYS);
        mixed = await unmanagedPartnerOf(director, 'a-own', 'Hidden group mixed partner');
        hiddenOnly = await unmanagedPartnerOf(director, 'none', 'Hidden group hidden-only partner');
        const linked = await admin(director, LINK, { p: mixed, c: seed().counterparties['b-own'] });
        expect(linked.errors).toEqual([]);
    }, 120_000);

    afterAll(async () => {
        try {
            await restoreHiddenFacts();
        } finally {
            await returnToSeedPartner(await staffToken('director'), made, KEYS);
        }
    });

    it('the group and ERP manager columns come only from the counterparties the caller sees', async () => {
        const a = (await rows('manager-a')).find(r => r.id === mixed)!;
        expect([a.counterpartyCount, a.groupNames, a.erpManagers]).toEqual([
            1,
            [GROUP_A.name],
            [MANAGER.a],
        ]);
        const b = (await rows('manager-b')).find(r => r.id === mixed)!;
        expect([b.counterpartyCount, b.groupNames, b.erpManagers]).toEqual([
            1,
            [GROUP_B.name],
            [MANAGER.b],
        ]);
    });

    it('the director sees what the managers see plus the hidden parts', async () => {
        const list = await rows('director');
        const both = list.find(r => r.id === mixed)!;
        expect(both.counterpartyCount).toBe(2);
        expect(both.groupNames).toEqual([GROUP_A.name, GROUP_B.name]);
        expect(both.erpManagers).toEqual([MANAGER.a, MANAGER.b]);
        const only = list.find(r => r.id === hiddenOnly)!;
        expect([only.groupNames, only.erpManagers]).toEqual([[GROUP_B.name], [MANAGER.none]]);
    });

    it('a partner reached only through a hidden counterparty is not listed, with or without the filter', async () => {
        for (const key of ['manager-a', 'manager-b'] as const) {
            expect(idsOf(await rows(key)), key).not.toContain(hiddenOnly);
            expect(idsOf(await rows(key, inGroup(GROUP_B.erpId))), key).not.toContain(hiddenOnly);
        }
    });

    it('filtering by the group of a hidden counterparty finds nothing through it', async () => {
        expect(await rows('manager-a', inGroup(GROUP_B.erpId))).toEqual([]);
        expect(idsOf(await rows('manager-a', inGroup(GROUP_A.erpId)))).toEqual([mixed]);
        expect(idsOf(await rows('manager-b', inGroup(GROUP_B.erpId)))).toEqual([mixed]);
        expect(await rows('manager-b', inGroup(GROUP_A.erpId))).toEqual([]);
    });

    it('the director finds the hidden parts by their group', async () => {
        expect(idsOf(await rows('director', inGroup(GROUP_B.erpId)))).toEqual(
            [mixed, hiddenOnly].sort(),
        );
        expect(idsOf(await rows('director', inGroup(GROUP_A.erpId)))).toEqual([mixed]);
    });
});

describe('portal users without a partner, counterparties of other groups the caller cannot see', () => {
    const own = (): Record<string, string> => ({
        [seed().counterparties['a-own']]: 'a-own',
        [seed().counterparties['b-own']]: 'b-own',
        [seed().counterparties['none']]: 'none',
    });

    beforeAll(async () => {
        await applyHiddenFacts({});
        await freeFromSeedPartner(await staffToken('director'), KEYS);
    }, 120_000);

    afterAll(async () => {
        try {
            await restoreHiddenFacts();
        } finally {
            await returnToSeedPartner(await staffToken('director'), [], KEYS);
        }
    });

    async function listed(key: Key, filter?: object): Promise<Map<string, string>> {
        const result = await admin<{ portalUsersWithoutPartner: { items: PortalRow[] } }>(
            await staffToken(key),
            PORTAL,
            { f: filter },
        );
        expect(result.errors, key).toEqual([]);
        const mine = own();
        return new Map(
            result
                .data!.portalUsersWithoutPartner.items.filter(i => mine[i.counterpartyId])
                .map(i => [mine[i.counterpartyId]!, i.groupName]),
        );
    }
    const byGroup = (...ids: string[]): object => ({ shortName: { inGroup: ids } });

    it('a visible row shows only its own group, a hidden counterparty is absent', async () => {
        expect([...(await listed('manager-a'))]).toEqual([['a-own', GROUP_A.name]]);
        expect([...(await listed('manager-b'))]).toEqual([['b-own', GROUP_B.name]]);
    });

    it('the director sees every row with its group', async () => {
        expect([...(await listed('director'))].sort()).toEqual([
            ['a-own', GROUP_A.name],
            ['b-own', GROUP_B.name],
            ['none', GROUP_B.name],
        ]);
    });

    it('filtering by the group of a hidden counterparty returns nothing the caller cannot see', async () => {
        expect((await listed('manager-a', byGroup(GROUP_B.erpId))).size).toBe(0);
        expect([...(await listed('manager-a', byGroup(GROUP_A.erpId))).keys()]).toEqual(['a-own']);
        expect([...(await listed('manager-b', byGroup(GROUP_B.erpId))).keys()]).toEqual(['b-own']);
        expect([...(await listed('director', byGroup(GROUP_B.erpId))).keys()].sort()).toEqual([
            'b-own',
            'none',
        ]);
    });
});
