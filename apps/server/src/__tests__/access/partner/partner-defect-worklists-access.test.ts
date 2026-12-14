import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import type { CounterpartyKey } from '../seed/fixture-plan';
import { freeFromSeedPartner, restoreToSeedPartner } from './free-seed-counterparty';
import { asRoleWithoutPartners } from '../harness/without-partners';

const CREATE = `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }`;
const CLEAR = `mutation($id: ID!) { clearPartnerOwner(partnerId: $id) { source } }`;
const UNMANAGED = `{ partnersWithoutManager(take: 50) { totalItems items { id name counterpartyCount groupNames erpManagers } } }`;
const UNMANAGED_IN_GROUP = `query($f: PartnerFilterParameter) { partnersWithoutManager(filter: $f, take: 50) { totalItems items { id } } }`;
const PORTAL = `{ portalUsersWithoutPartner(take: 50) { totalItems items { userId counterpartyId groupName } } }`;
const PORTAL_IN_GROUP = `query($f: CounterpartyFilterParameter) { portalUsersWithoutPartner(filter: $f, take: 50) { totalItems items { userId } } }`;

type Unmanaged = {
    partnersWithoutManager: { totalItems: number; items: { id: string; name: string }[] };
};
type Portal = {
    portalUsersWithoutPartner: { totalItems: number; items: { userId: string }[] };
};

const VISIBLE_NAME = 'Defect worklist visible';
const OTHER_NAME = 'Defect worklist other';
const made: string[] = [];
const ids: Record<string, string> = {};

// Free the counterparty from whichever partner holds it, then give it an unmanaged partner.
async function unmanagedPartner(token: string, key: CounterpartyKey, name: string): Promise<void> {
    const counterpartyId = seed().counterparties[key];
    await freeFromSeedPartner(token, [key]);
    const created = await admin<{ createPartner: { id: string } }>(token, CREATE, {
        i: { counterpartyId, name, responsibleAdministratorId: seed().admins['manager-a'] },
    });
    expect(created.errors).toEqual([]);
    const id = created.data!.createPartner.id;
    const cleared = await admin(token, CLEAR, { id });
    expect(cleared.errors).toEqual([]);
    made.push(id);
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
        await restoreToSeedPartner(director, made);
    });

    it('a role without ReadPartners is refused', async () => {
        await asRoleWithoutPartners(async token => {
            const result = await admin(token, UNMANAGED);
            expect(result.errors.join()).toMatch(DENIED);
        });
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

    it('a group filter only narrows what the caller already sees', async () => {
        const filter = { counterpartyName: { notInGroup: ['no-such-group'] } };
        for (const key of ['manager-a', 'manager-b', 'head-a', 'director'] as const) {
            const seen = await listed(key);
            const result = await admin<Unmanaged>(await staffToken(key), UNMANAGED_IN_GROUP, {
                f: filter,
            });
            expect(result.errors, key).toEqual([]);
            for (const item of result.data!.partnersWithoutManager.items)
                expect(seen.has(item.id), key).toBe(true);
            const none = await admin<Unmanaged>(await staffToken(key), UNMANAGED_IN_GROUP, {
                f: { counterpartyName: { inGroup: ['no-such-group'] } },
            });
            expect(none.data!.partnersWithoutManager.totalItems, key).toBe(0);
        }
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

    it('a group filter only narrows what the holder already sees', async () => {
        for (const key of ['manager-a', 'manager-b', 'head-a', 'director'] as const) {
            const token = await staffToken(key);
            const seen = new Set(
                (await admin<Portal>(token, PORTAL)).data!.portalUsersWithoutPartner.items.map(
                    i => i.userId,
                ),
            );
            const result = await admin<Portal>(token, PORTAL_IN_GROUP, {
                f: { shortName: { notInGroup: ['no-such-group'] } },
            });
            expect(result.errors, key).toEqual([]);
            for (const item of result.data!.portalUsersWithoutPartner.items)
                expect(seen.has(item.userId), key).toBe(true);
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
