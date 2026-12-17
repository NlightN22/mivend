import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { testDbConnection } from '../harness/test-database';
import { DEPARTMENTS, counterpartyErpId } from '../seed/fixture-plan';
import { freeFromSeedPartner, restoreToSeedPartner } from './free-seed-counterparty';

const ROWS = `query($t: ID!, $s: String) { territoryPartnerMembers(territoryId: $t, options: { search: $s }) { totalItems items { partnerId partnerName partnerNumber visibleCounterpartyCount hiddenCounterpartyCount counterparties { id erpId name inn } } } }`;
const ROLES = `query($id: ID!) { administrator(id: $id) { user { roles { id } } } }`;
const SET_ROLES = `mutation($i: UpdateAdministratorInput!) { updateAdministrator(input: $i) { id } }`;
const ADD = `mutation($t: ID!, $p: [ID!]!) { addTerritoryPartners(territoryId: $t, partnerIds: $p) { id } }`;

interface Row {
    partnerId: string;
    partnerName: string | null;
    partnerNumber: string | null;
    visibleCounterpartyCount: number | null;
    hiddenCounterpartyCount: number | null;
    counterparties: { id: string; erpId: string; name: string; inn: string | null }[];
}

const suffix = Math.random().toString(36).slice(2, 10);
const password = 'terr-rows-pass-1';
const created: { roleIds: string[]; adminIds: string[]; territoryId?: string } = {
    roleIds: [],
    adminIds: [],
};
const original = new Map<string, string[]>();
let root: string;
let director: string;
let territoryId: string;
let partnerA: { id: string; name: string };
let partnerB: { id: string; name: string };
let ownPartnerId: string | undefined;
let withoutPartnerScope: string;
let withoutCounterpartyRight: string;
let branchHead: string;

const baseUrl = (): string => inject('accessBaseUrl');
const call = <T>(token: string, query: string, variables?: Record<string, unknown>): Promise<T> =>
    gqlOk<T>(baseUrl(), 'admin-api', query, variables, token);

async function rows(token: string, search?: string): Promise<{ total: number; items: Row[] }> {
    const result = await admin<{
        territoryPartnerMembers: { totalItems: number; items: Row[] };
    }>(token, ROWS, { t: territoryId, s: search });
    expect(result.errors).toEqual([]);
    return {
        total: result.data!.territoryPartnerMembers.totalItems,
        items: result.data!.territoryPartnerMembers.items,
    };
}

async function partnerOf(key: 'a-own' | 'b-own'): Promise<{ id: string; name: string }> {
    const found = await call<{
        counterparties: { items: { currentPartner: { id: string; name: string } | null }[] };
    }>(
        director,
        'query($ids: [String!]) { counterparties(options: { take: 1, erpIds: $ids }) { items { currentPartner { id name } } } }',
        { ids: [counterpartyErpId(key)] },
    );
    return found.counterparties.items[0].currentPartner!;
}

async function role(
    permissions: string[],
    scopes: Record<string, string>,
    label: string,
): Promise<string> {
    const code = `probe-terr-rows-${label}-${suffix}`;
    const made = await call<{ createRole: { id: string } }>(
        root,
        `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
        { i: { code, description: code, permissions } },
    );
    created.roleIds.push(made.createRole.id);
    await call(
        root,
        `mutation($r: String!, $c: String!) { setRoleAccessScopeConfig(roleCode: $r, accessScopeConfig: $c) }`,
        { r: code, c: JSON.stringify(scopes) },
    );
    return made.createRole.id;
}

async function account(roleId: string, label: string): Promise<{ id: string; token: string }> {
    const email = `terr-rows-${label}-${suffix}@access.test`;
    const made = await call<{ createAdministrator: { id: string } }>(
        root,
        `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
        {
            i: {
                firstName: 'Rows',
                lastName: label,
                emailAddress: email,
                password,
                roleIds: [roleId],
            },
        },
    );
    created.adminIds.push(made.createAdministrator.id);
    return {
        id: made.createAdministrator.id,
        token: await login(baseUrl(), 'admin-api', email, password),
    };
}

beforeAll(async () => {
    root = await staffToken('superadmin');
    director = await staffToken('director');
    const read = ['ReadTerritories', 'ReadPartners'];
    const own = await role(
        [...read, 'ReadCounterparty'],
        { territory: 'all', partner: 'own', counterparty: 'all' },
        'own',
    );
    withoutPartnerScope = (await account(own, 'own')).token;
    const noRight = await role(
        read,
        { territory: 'all', partner: 'all', counterparty: 'all' },
        'noright',
    );
    withoutCounterpartyRight = (await account(noRight, 'noright')).token;
    const wide = await role(
        [...read, 'ReadCounterparty'],
        { territory: 'all', partner: 'all' },
        'wide',
    );
    const headId = seed().admins['head-a'];
    const current = await admin<{ administrator: { user: { roles: { id: string }[] } } }>(
        root,
        ROLES,
        { id: headId },
    );
    const ids = current.data!.administrator.user.roles.map(r => r.id);
    original.set(headId, ids);
    await call(root, SET_ROLES, { i: { id: headId, roleIds: [...ids, wide] } });
    branchHead = await staffToken('head-a');

    // The seed keeps both counterparties under one partner; b-own gets its own for the spec.
    await freeFromSeedPartner(director, ['b-own']);
    const made = await call<{ createPartner: { id: string } }>(
        director,
        `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }`,
        {
            i: {
                counterpartyId: seed().counterparties['b-own'],
                name: `probe rows partner ${suffix}`,
                responsibleAdministratorId: seed().admins['manager-b'],
            },
        },
    );
    ownPartnerId = made.createPartner.id;
    partnerA = await partnerOf('a-own');
    partnerB = await partnerOf('b-own');
    const channel = await call<{ createSalesChannel: { id: string } }>(
        director,
        `mutation($n: String!) { createSalesChannel(name: $n) { id } }`,
        { n: `probe rows channel ${suffix}` },
    );
    const territory = await call<{ createTerritory: { id: string } }>(
        director,
        `mutation($i: CreateTerritoryInput!) { createTerritory(input: $i) { id } }`,
        {
            i: {
                name: `probe rows ${suffix}`,
                departmentErpId: DEPARTMENTS.root,
                channelId: channel.createSalesChannel.id,
                assigneeAdministratorId: seed().admins['manager-a'],
            },
        },
    );
    territoryId = territory.createTerritory.id;
    created.territoryId = territoryId;
    await call(director, ADD, { t: territoryId, p: [partnerA.id, partnerB.id] });
});

afterAll(async () => {
    const client = new Client({ ...testDbConnection(), database: inject('accessDatabase') });
    await client.connect();
    try {
        await client.query('DELETE FROM "partner_territory_member" WHERE "territoryId" = $1', [
            created.territoryId,
        ]);
        await client.query('DELETE FROM "territory_assignee" WHERE "territoryId" = $1', [
            created.territoryId,
        ]);
        await client.query('DELETE FROM "territory" WHERE id = $1', [created.territoryId]);
        await client.query(`DELETE FROM "sales_channel" WHERE name = $1`, [
            `probe rows channel ${suffix}`,
        ]);
    } finally {
        await client.end();
    }
    if (ownPartnerId) await restoreToSeedPartner(director, [ownPartnerId]);
    for (const [id, roleIds] of original) await admin(root, SET_ROLES, { i: { id, roleIds } });
    for (const id of created.adminIds)
        await admin(root, `mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, { id });
    for (const id of created.roleIds)
        await admin(root, `mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
});

describe('territory partner rows: counterparty details', () => {
    it('a caller outside the partner scope gets placeholders only and finds nothing by either search', async () => {
        const all = await rows(withoutPartnerScope);
        expect(all.total).toBe(2);
        for (const row of all.items) {
            expect(row).toMatchObject({
                partnerName: null,
                partnerNumber: null,
                visibleCounterpartyCount: null,
                hiddenCounterpartyCount: null,
                counterparties: [],
            });
        }
        expect((await rows(withoutPartnerScope, partnerA.name)).total).toBe(0);
        expect((await rows(withoutPartnerScope, counterpartyErpId('a-own'))).total).toBe(0);
    });

    it('a caller without the counterparty right sees the partners and only the number of counterparties', async () => {
        const all = await rows(withoutCounterpartyRight);
        const row = all.items.find(i => i.partnerId === partnerA.id)!;
        expect(row.partnerName).toBe(partnerA.name);
        expect(row).toMatchObject({ visibleCounterpartyCount: 0, counterparties: [] });
        expect(row.hiddenCounterpartyCount).toBeGreaterThan(0);
        expect((await rows(withoutCounterpartyRight, partnerA.name)).total).toBe(1);
        expect((await rows(withoutCounterpartyRight, counterpartyErpId('a-own'))).total).toBe(0);
    });

    it('a counterparty outside the branch of the caller is neither shown nor searchable', async () => {
        const all = await rows(branchHead);
        const own = all.items.find(i => i.partnerId === partnerA.id)!;
        const other = all.items.find(i => i.partnerId === partnerB.id)!;
        expect(own.counterparties.map(c => c.erpId)).toContain(counterpartyErpId('a-own'));
        expect(other).toMatchObject({ visibleCounterpartyCount: 0, counterparties: [] });
        expect(other.hiddenCounterpartyCount).toBeGreaterThan(0);
        expect((await rows(branchHead, counterpartyErpId('a-own'))).total).toBe(1);
        expect((await rows(branchHead, counterpartyErpId('b-own'))).total).toBe(0);
        expect((await rows(branchHead, partnerB.name)).total).toBe(1);
    });

    it('the whole-company reader sees every counterparty behind both partners', async () => {
        const all = await rows(director);
        expect(all.items.flatMap(i => i.counterparties.map(c => c.erpId))).toEqual(
            expect.arrayContaining([counterpartyErpId('a-own'), counterpartyErpId('b-own')]),
        );
        expect(all.items.every(i => i.hiddenCounterpartyCount === 0)).toBe(true);
    });
});
