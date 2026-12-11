import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import type { CounterpartyKey } from '../seed/fixture-plan';

const CREATE = `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }`;
const UPDATE = `mutation($id: ID!, $i: PartnerInput!) { updatePartner(id: $id, input: $i) { id } }`;
const FIND = `query($n: String!) { partners(options: { take: 20, filter: { counterpartyName: { contains: $n } } }) { items { id } } }`;
const UNLINK = `mutation($p: ID!, $c: ID!) { unlinkPartnerCounterparty(partnerId: $p, counterpartyId: $c) { id } }`;
const UNMANAGED = `{ partnersWithoutManager(take: 50) { totalItems items { id name counterpartyCount } } }`;
const PORTAL = `{ portalUsersWithoutPartner(take: 50) { totalItems items { userId counterpartyId } } }`;

type Unmanaged = {
    partnersWithoutManager: { totalItems: number; items: { id: string; name: string }[] };
};
type Portal = {
    portalUsersWithoutPartner: { totalItems: number; items: { userId: string }[] };
};

const VISIBLE_NAME = 'Defect worklist visible';
const OTHER_NAME = 'Defect worklist other';
const made: { key: CounterpartyKey; partner: string }[] = [];
const ids: Record<string, string> = {};

// A counterparty may sit in a partner left by another spec; free it first, then give it an unmanaged partner.
async function unmanagedPartner(token: string, key: CounterpartyKey, name: string): Promise<void> {
    const counterpartyId = seed().counterparties[key];
    const found = await admin<{ partners: { items: { id: string }[] } }>(token, FIND, {
        n: `Access client ${key}`,
    });
    for (const partner of found.data?.partners.items ?? [])
        await admin(token, UNLINK, { p: partner.id, c: counterpartyId });
    const created = await admin<{ createPartner: { id: string } }>(token, CREATE, {
        i: { counterpartyId, name },
    });
    expect(created.errors).toEqual([]);
    const id = created.data!.createPartner.id;
    const cleared = await admin(token, UPDATE, {
        id,
        i: { name, responsibleAdministratorId: null },
    });
    expect(cleared.errors).toEqual([]);
    made.push({ key, partner: id });
    ids[name] = id;
}

const listed = async (
    key: 'manager-a' | 'manager-b' | 'head-a' | 'director' | 'superadmin',
): Promise<Set<string>> => {
    const result = await admin<Unmanaged>(await staffToken(key), UNMANAGED);
    expect(result.errors, key).toEqual([]);
    return new Set(result.data!.partnersWithoutManager.items.map(i => i.id));
};

describe('partners without a manager', () => {
    beforeAll(async () => {
        const director = await staffToken('director');
        await unmanagedPartner(director, 'a-point', VISIBLE_NAME);
        await unmanagedPartner(director, 'none', OTHER_NAME);
    });

    afterAll(async () => {
        const director = await staffToken('director');
        for (const { key, partner } of made) {
            await admin(director, UNLINK, { p: partner, c: seed().counterparties[key] });
            await admin(director, UPDATE, {
                id: partner,
                i: { name: `${key} retired`, status: 'inactive' },
            });
        }
    });

    it('a role without ReadPartners is refused', async () => {
        const result = await admin(await staffToken('operator-a'), UNMANAGED);
        expect(result.errors.join()).toMatch(DENIED);
    });

    it('the whole-company scope sees every unmanaged partner', async () => {
        for (const key of ['director', 'superadmin'] as const) {
            const all = await listed(key);
            expect(all.has(ids[VISIBLE_NAME]), key).toBe(true);
            expect(all.has(ids[OTHER_NAME]), key).toBe(true);
        }
    });

    it('a manager sees the unmanaged partner of a counterparty it sees, and not the others', async () => {
        const managerA = await listed('manager-a');
        expect(managerA.has(ids[VISIBLE_NAME])).toBe(true);
        expect(managerA.has(ids[OTHER_NAME])).toBe(false);
        const managerB = await listed('manager-b');
        expect(managerB.has(ids[VISIBLE_NAME])).toBe(false);
        expect(managerB.has(ids[OTHER_NAME])).toBe(false);
    });

    it('no limited scope sees more than the whole-company reader', async () => {
        const all = await listed('director');
        for (const key of ['manager-a', 'manager-b', 'head-a'] as const)
            for (const id of await listed(key)) expect(all.has(id), key).toBe(true);
    });
});

describe('portal users without a partner', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'partner-defects-pass-1';
    const suffix = Math.random().toString(36).slice(2, 10);
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let root: string;

    async function probe(label: string, permissions: string[], scope: object): Promise<string> {
        const code = `probe-defects-${label}-${suffix}`;
        const call = <T>(query: string, variables: Record<string, unknown>): Promise<T> =>
            gqlOk<T>(base(), 'admin-api', query, variables, root);
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            { i: { code, description: code, permissions } },
        );
        created.roles.push(role.createRole.id);
        await call(
            `mutation($r: String!, $c: String!) { setRoleAccessScopeConfig(roleCode: $r, accessScopeConfig: $c) }`,
            { r: code, c: JSON.stringify(scope) },
        );
        const email = `${code}@access.test`;
        const account = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Defects',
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

    it('needs both ReadPartners and ManageCounterpartyPortalAccess', async () => {
        const partnersOnly = await probe('partners', ['ReadPartners'], { partner: 'all' });
        const portalOnly = await probe('portal', ['ManageCounterpartyPortalAccess'], {});
        const none = await staffToken('operator-a');
        for (const token of [partnersOnly, portalOnly, none]) {
            const result = await admin(token, PORTAL);
            expect(result.errors.join()).toMatch(DENIED);
        }
    });

    it('every holder lists a subset of what the whole-company reader lists', async () => {
        const ofRoot = await admin<Portal>(root, PORTAL);
        expect(ofRoot.errors).toEqual([]);
        const all = new Set(ofRoot.data!.portalUsersWithoutPartner.items.map(i => i.userId));
        for (const key of ['manager-a', 'manager-b', 'head-a', 'director'] as const) {
            const result = await admin<Portal>(await staffToken(key), PORTAL);
            expect(result.errors, key).toEqual([]);
            for (const item of result.data!.portalUsersWithoutPartner.items)
                expect(all.has(item.userId), key).toBe(true);
        }
    });

    it('a holder whose counterparty scope reaches nothing gets an empty list', async () => {
        const token = await probe(
            'scoped',
            ['ReadPartners', 'ReadCounterparty', 'ManageCounterpartyPortalAccess'],
            { partner: 'all', counterparty: 'own' },
        );
        const result = await admin<Portal>(token, PORTAL);
        expect(result.errors).toEqual([]);
        expect(result.data!.portalUsersWithoutPartner).toEqual({ totalItems: 0, items: [] });
    });
});
