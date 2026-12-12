import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { counterpartyErpId, type ActorKey } from '../seed/fixture-plan';
import { freeFromSeedPartner, restoreToSeedPartner } from './free-seed-counterparty';

const CREATE = `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }`;
const LINK = `mutation($p: ID!, $c: ID!) { linkPartnerCounterparty(partnerId: $p, counterpartyId: $c) { id } }`;
const LIST = `{ partners(options: { take: 100 }) { items { id name counterpartyCount } } }`;
const ONE = `query($id: ID!) { partner(id: $id) { id name counterpartyCount } }`;
const LINKED = `query($id: ID!) { partnerCounterparties(partnerId: $id) { totalItems items { erpId name inn } } }`;
const OVERLAPS = `{ partnerTaxIdOverlaps(take: 50) { totalItems items { taxId partners { id } } } }`;
const CREDIT = `query($id: ID!) { partner(id: $id) { id name creditLimitAmount creditTermDays } }`;
const COLUMN = `query($e: [String!]!, $f: CounterpartyFilterParameter) {
    counterparties(options: { erpIds: $e, filter: $f }) { items { erpId currentPartner { id name } } }
}`;
const RENAME = `mutation($id: ID!, $i: PartnerInput!) { updatePartner(id: $id, input: $i) { id name } }`;

type Key = 'own' | 'foreign' | 'team';
const ids = {} as Record<Key, string>;
const names: Record<Key, string> = {
    own: 'Access partner own',
    foreign: 'Access partner foreign',
    team: 'Access partner free',
};

const VISIBLE: Record<'manager-a' | 'manager-b' | 'head-a' | 'director', Key[]> = {
    'manager-a': ['own'],
    'manager-b': ['foreign'],
    'head-a': ['own', 'team'],
    director: ['own', 'foreign', 'team'],
};

// The partner of manager-a also holds b-own, which manager-a cannot see; the foreign partner holds b-team.
beforeAll(async () => {
    const director = await staffToken('director');
    await freeFromSeedPartner(director, ['a-own', 'a-free', 'b-team', 'b-own']);
    const make = async (key: Key, counterparty: string, owner: ActorKey): Promise<void> => {
        const result = await admin<{ createPartner: { id: string } }>(director, CREATE, {
            i: {
                counterpartyId: seed().counterparties[counterparty as 'a-own'],
                name: names[key],
                responsibleAdministratorId: seed().admins[owner],
            },
        });
        expect(result.errors).toEqual([]);
        ids[key] = result.data!.createPartner.id;
    };
    await make('own', 'a-own', 'manager-a');
    await make('foreign', 'b-team', 'manager-b');
    await make('team', 'a-free', 'head-a');
    const link = await admin(director, LINK, { p: ids.own, c: seed().counterparties['b-own'] });
    expect(link.errors).toEqual([]);
});

// The partner of a-free stays: that counterparty has no partner in the seed.
afterAll(async () => {
    const director = await staffToken('director');
    await restoreToSeedPartner(director, [ids.own, ids.foreign].filter(Boolean));
});

describe('partner visibility by scope', () => {
    it.each(Object.keys(VISIBLE) as (keyof typeof VISIBLE)[])(
        '%s lists and opens exactly the partners of its scope; a hidden one answers null',
        async key => {
            const token = await staffToken(key);
            const list = await admin<{ partners: { items: { name: string }[] } }>(token, LIST);
            expect(list.errors).toEqual([]);
            const listed = list
                .data!.partners.items.map(i => i.name)
                .filter(n => n.startsWith('Access partner'));
            expect(listed.sort()).toEqual(VISIBLE[key].map(k => names[k]).sort());
            for (const k of Object.keys(ids) as Key[]) {
                const one = await admin<{ partner: { id: string } | null }>(token, ONE, {
                    id: ids[k],
                });
                expect(one.errors).toEqual([]);
                expect(one.data!.partner !== null, `${key} opens ${k}`).toBe(
                    VISIBLE[key].includes(k),
                );
            }
        },
    );

    it('a role without ReadPartners is refused everywhere', async () => {
        const token = await staffToken('operator-a');
        for (const [query, variables] of [
            [LIST, undefined],
            [ONE, { id: ids.own }],
            [LINKED, { id: ids.own }],
            [OVERLAPS, undefined],
        ] as const) {
            const result = await admin(token, query, variables);
            expect(result.errors.join()).toMatch(DENIED);
        }
    });
});

describe('partner counterparties of a partner', () => {
    it('hide the counterparties the owner cannot see, in the list and the count', async () => {
        const manager = await staffToken('manager-a');
        const linked = await admin<{
            partnerCounterparties: { totalItems: number; items: { name: string }[] };
        }>(manager, LINKED, { id: ids.own });
        expect(linked.errors).toEqual([]);
        expect(linked.data!.partnerCounterparties.totalItems).toBe(1);
        expect(JSON.stringify(linked.data)).not.toContain('b-own');
        const one = await admin<{ partner: { counterpartyCount: number } }>(manager, ONE, {
            id: ids.own,
        });
        expect(one.data!.partner.counterpartyCount).toBe(1);
        const all = await admin<{ partnerCounterparties: { totalItems: number } }>(
            await staffToken('director'),
            LINKED,
            { id: ids.own },
        );
        expect(all.data!.partnerCounterparties.totalItems).toBe(2);
    });

    it('of a partner outside the scope answer an empty list', async () => {
        const result = await admin<{
            partnerCounterparties: { totalItems: number; items: unknown[] };
        }>(await staffToken('manager-a'), LINKED, { id: ids.foreign });
        expect(result.errors).toEqual([]);
        expect(result.data!.partnerCounterparties).toEqual({ totalItems: 0, items: [] });
    });
});

describe('current partner column of the counterparties list', () => {
    type Row = { erpId: string; currentPartner: { id: string | null; name: string | null } | null };
    const rows = async (
        who: ActorKey,
        f?: object,
    ): Promise<Record<string, Row['currentPartner']>> => {
        const result = await admin<{ counterparties: { items: Row[] } }>(
            await staffToken(who),
            COLUMN,
            { e: (['a-own', 'b-team'] as const).map(counterpartyErpId), f },
        );
        expect(result.errors).toEqual([]);
        return Object.fromEntries(
            result.data!.counterparties.items.map(r => [r.erpId, r.currentPartner]),
        );
    };

    it('names the partner inside the caller partner scope and masks one outside it, keeping that it exists', async () => {
        const manager = await rows('manager-a');
        expect(manager[counterpartyErpId('a-own')]).toEqual({ id: ids.own, name: names.own });
        expect(manager[counterpartyErpId('b-team')]).toEqual({ id: null, name: null });
        expect(JSON.stringify(manager)).not.toContain(ids.foreign);
        const director = await rows('director');
        expect(director[counterpartyErpId('b-team')]).toEqual({
            id: ids.foreign,
            name: names.foreign,
        });
    });

    it('finds a masked partner by hasPartner without revealing it', async () => {
        const found = await rows('manager-a', { hasPartner: { eq: true } });
        expect(Object.keys(found).sort()).toEqual(
            ['a-own', 'b-team'].map(k => counterpartyErpId(k as 'a-own')).sort(),
        );
        expect(await rows('manager-a', { hasPartner: { eq: false } })).toEqual({});
    });
});

describe('partner tax id overlaps', () => {
    it('list only partners of the caller scope', async () => {
        for (const key of ['manager-a', 'manager-b', 'head-a', 'director'] as const) {
            const result = await admin<{
                partnerTaxIdOverlaps: { items: { partners: { id: string }[] }[] };
            }>(await staffToken(key), OVERLAPS);
            expect(result.errors, key).toEqual([]);
            const visible = new Set(VISIBLE[key].map(k => ids[k]));
            const shown = result.data!.partnerTaxIdOverlaps.items.flatMap(i => i.partners);
            const own = shown.filter(p => Object.values(ids).includes(p.id));
            expect(
                own.every(p => visible.has(p.id)),
                key,
            ).toBe(true);
        }
    });
});

describe('partner writes', () => {
    const rename = (token: string, id: string, name: string): ReturnType<typeof admin> =>
        admin(token, RENAME, { id, i: { name } });
    const nameOf = async (id: string): Promise<string | undefined> =>
        (await admin<{ partner: { name: string } }>(await staffToken('director'), ONE, { id })).data
            ?.partner.name;

    it('a reader without EditPartners cannot write, even its own partner', async () => {
        const result = await rename(await staffToken('manager-a'), ids.own, 'Hijacked');
        expect(result.errors.join()).toMatch(DENIED);
        expect(await nameOf(ids.own)).toBe(names.own);
    });

    it('an editor is refused a partner outside its scope and may not hand one outside it', async () => {
        const head = await staffToken('head-a');
        const outside = await rename(head, ids.foreign, 'Hijacked');
        expect(outside.errors.join()).toMatch(DENIED);
        expect(await nameOf(ids.foreign)).toBe(names.foreign);
        const handOver = await admin(head, RENAME, {
            id: ids.team,
            i: { name: names.team, responsibleAdministratorId: seed().admins['manager-b'] },
        });
        expect(handOver.errors).not.toEqual([]);
        const list = await admin<{ partner: { id: string } | null }>(head, ONE, { id: ids.team });
        expect(list.data!.partner).not.toBeNull();
    });

    it('linking a counterparty outside the editor scope is refused', async () => {
        const result = await admin(await staffToken('head-a'), LINK, {
            p: ids.team,
            c: seed().counterparties['b-own'],
        });
        expect(result.errors).not.toEqual([]);
    });
});

describe('partner credit figures', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'partner-credit-pass-1';
    const suffix = Math.random().toString(36).slice(2, 10);
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let root: string;

    async function actor(label: string, permissions: string[]): Promise<string> {
        const code = `probe-partner-credit-${label}-${suffix}`;
        const call = <T>(query: string, variables: Record<string, unknown>): Promise<T> =>
            gqlOk<T>(base(), 'admin-api', query, variables, root);
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            { i: { code, description: code, permissions } },
        );
        created.roles.push(role.createRole.id);
        await call(
            `mutation($r: String!, $c: String!) { setRoleAccessScopeConfig(roleCode: $r, accessScopeConfig: $c) }`,
            { r: code, c: JSON.stringify({ partner: 'all' }) },
        );
        const email = `${code}@access.test`;
        const account = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Credit',
                    lastName: label,
                    emailAddress: email,
                    password,
                    roleIds: [role.createRole.id],
                },
            },
        );
        created.admins.push(account.createAdministrator.id);
        return login(base(), 'admin-api', email, password);
    }

    beforeAll(async () => {
        root = await staffToken('superadmin');
    });

    afterAll(async () => {
        for (const id of created.admins)
            await admin(root, `mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, {
                id,
            });
        for (const id of created.roles)
            await admin(root, `mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
    });

    it('a ReadPartners holder without ReadCounterpartyCredit is refused the figures but reads the partner', async () => {
        const token = await actor('plain', ['ReadPartners']);
        const denied = await admin(token, CREDIT, { id: ids.own });
        expect(denied.errors.join()).toMatch(DENIED);
        const plain = await admin<{ partner: { name: string } | null }>(token, ONE, {
            id: ids.own,
        });
        expect(plain.errors).toEqual([]);
        expect(plain.data!.partner).not.toBeNull();
    });

    it('a holder of ReadPartners and ReadCounterpartyCredit gets the figures', async () => {
        const token = await actor('credit', ['ReadPartners', 'ReadCounterpartyCredit']);
        const result = await admin<{ partner: { name: string } | null }>(token, CREDIT, {
            id: ids.own,
        });
        expect(result.errors).toEqual([]);
        expect(result.data!.partner!.name).toBe(names.own);
    });
});
