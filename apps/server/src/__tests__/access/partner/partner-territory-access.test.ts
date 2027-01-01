import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { testDbConnection } from '../harness/test-database';
import { DEPARTMENTS, counterpartyErpId } from '../seed/fixture-plan';

const BY_TERRITORY = `query($t: ID!) { territoryPartnerMembers(territoryId: $t) { totalItems items { partnerId partnerNumber partnerName territoryName } } }`;
const BY_PARTNER = `query($p: ID!) { partnerTerritoryMembers(partnerId: $p) { totalItems items { partnerNumber } } }`;
const ADD = `mutation($t: ID!, $p: [ID!]!) { addTerritoryPartners(territoryId: $t, partnerIds: $p) { id partnerId partnerNumber } }`;
const CLOSE = `mutation($t: ID!, $p: [ID!]!) { closeTerritoryPartners(territoryId: $t, partnerIds: $p) { id } }`;
const TRANSFER = `mutation($i: CreateTerritoryTransferInput!) { createTerritoryTransferRequest(input: $i) { id } }`;

const suffix = Math.random().toString(36).slice(2, 10);
const email = `terr-all-partner-own-${suffix}@access.test`;
const password = 'terr-all-partner-own-pass-1';
const created: { roleId?: string; adminId?: string; territoryId?: string } = {};
let probe: string;
let director: string;
let territoryId: string;
let partnerId: string;

const baseUrl = (): string => inject('accessBaseUrl');
const call = <T>(token: string, query: string, variables?: Record<string, unknown>): Promise<T> =>
    gqlOk<T>(baseUrl(), 'admin-api', query, variables, token);

beforeAll(async () => {
    const root = await staffToken('superadmin');
    director = await staffToken('director');
    const code = `probe-terr-all-partner-own-${suffix}`;
    const role = await call<{ createRole: { id: string } }>(
        root,
        `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
        {
            i: {
                code,
                description: code,
                permissions: ['ReadTerritories', 'EditTerritories', 'ReadPartners'],
            },
        },
    );
    created.roleId = role.createRole.id;
    await call(
        root,
        `mutation($r: String!, $c: String!) { setRoleAccessScopeConfig(roleCode: $r, accessScopeConfig: $c) }`,
        { r: code, c: JSON.stringify({ territory: 'all', partner: 'own' }) },
    );
    const account = await call<{ createAdministrator: { id: string } }>(
        root,
        `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
        {
            i: {
                firstName: 'Territory',
                lastName: 'Probe',
                emailAddress: email,
                password,
                roleIds: [created.roleId],
            },
        },
    );
    created.adminId = account.createAdministrator.id;
    probe = await login(baseUrl(), 'admin-api', email, password);

    const channel = await call<{ createSalesChannel: { id: string } }>(
        director,
        `mutation($n: String!) { createSalesChannel(name: $n) { id } }`,
        { n: `probe channel ${suffix}` },
    );
    const territory = await call<{ createTerritory: { id: string } }>(
        director,
        `mutation($i: CreateTerritoryInput!) { createTerritory(input: $i) { id } }`,
        {
            i: {
                name: `probe ${suffix}`,
                departmentErpId: DEPARTMENTS.root,
                channelId: channel.createSalesChannel.id,
                assigneeAdministratorId: seed().admins['manager-a'],
            },
        },
    );
    territoryId = territory.createTerritory.id;
    created.territoryId = territoryId;
    const found = await call<{
        counterparties: { items: { id: string; currentPartner: { id: string } | null }[] };
    }>(
        director,
        'query($ids: [String!]) { counterparties(options: { take: 1, erpIds: $ids }) { items { id currentPartner { id } } } }',
        { ids: [counterpartyErpId('a-own')] },
    );
    await call(director, ADD, {
        p: [found.counterparties.items[0].currentPartner!.id],
        t: territoryId,
    });
    const rows = await call<{ territoryPartnerMembers: { items: { partnerId: string }[] } }>(
        director,
        BY_TERRITORY,
        { t: territoryId },
    );
    partnerId = rows.territoryPartnerMembers.items[0].partnerId;
});

afterAll(async () => {
    const root = await staffToken('superadmin');
    const client = new Client({ ...testDbConnection(), database: inject('accessDatabase') });
    await client.connect();
    try {
        await client.query('DELETE FROM "partner_territory_member"');
        if (created.territoryId) {
            await client.query('DELETE FROM "territory_assignee" WHERE "territoryId" = $1', [
                created.territoryId,
            ]);
            await client.query('DELETE FROM "territory" WHERE id = $1', [created.territoryId]);
        }
        await client.query(`DELETE FROM "sales_channel" WHERE name = $1`, [
            `probe channel ${suffix}`,
        ]);
    } finally {
        await client.end();
    }
    if (created.adminId)
        await admin(root, `mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, {
            id: created.adminId,
        });
    if (created.roleId)
        await admin(root, `mutation($id: ID!) { deleteRole(id: $id) { result } }`, {
            id: created.roleId,
        });
});

describe('partner territory members access', () => {
    it('a role without ReadTerritories is refused every read', async () => {
        const token = await staffToken('operator-a');
        for (const [query, variables] of [
            [BY_TERRITORY, { t: territoryId }],
            [BY_PARTNER, { p: partnerId }],
        ] as const) {
            expect((await admin(token, query, variables)).errors.join()).toMatch(DENIED);
        }
    });

    it('masks the partner number and name outside the partner scope', async () => {
        const masked = await admin<{
            territoryPartnerMembers: { items: Record<string, string | null>[] };
        }>(probe, BY_TERRITORY, { t: territoryId });
        expect(masked.errors).toEqual([]);
        const [row] = masked.data!.territoryPartnerMembers.items;
        expect(row).toMatchObject({
            partnerNumber: null,
            partnerName: null,
            territoryName: `probe ${suffix}`,
        });
        const byPartner = await admin<{
            partnerTerritoryMembers: { items: Record<string, string | null>[] };
        }>(probe, BY_PARTNER, { p: partnerId });
        expect(byPartner.data!.partnerTerritoryMembers.items[0].partnerNumber).toBeNull();
    });

    it('the whole-company reader sees the names', async () => {
        const open = await admin<{
            territoryPartnerMembers: {
                items: { partnerNumber: string | null; partnerName: string | null }[];
            };
        }>(director, BY_TERRITORY, { t: territoryId });
        expect(open.data!.territoryPartnerMembers.items[0].partnerName).toBeTruthy();
        expect(open.data!.territoryPartnerMembers.items[0].partnerNumber).toBeTruthy();
    });

    it('a reader without EditTerritories is refused add, close and transfer by partner', async () => {
        const token = await staffToken('manager-a');
        for (const [query, variables] of [
            [ADD, { t: territoryId, p: [partnerId] }],
            [CLOSE, { t: territoryId, p: [partnerId] }],
            [
                TRANSFER,
                {
                    i: {
                        fromTerritoryId: territoryId,
                        toTerritoryId: territoryId,
                        partnerIds: [partnerId],
                        reason: 'x',
                    },
                },
            ],
        ] as const) {
            expect((await admin(token, query, variables)).errors.join()).toMatch(DENIED);
        }
    });

    it('a writer whose partner scope does not cover the partner is refused add and close and nothing changes', async () => {
        expect((await admin(probe, ADD, { t: territoryId, p: [partnerId] })).errors.join()).toMatch(
            DENIED,
        );
        expect(
            (await admin(probe, CLOSE, { t: territoryId, p: [partnerId] })).errors.join(),
        ).toMatch(DENIED);
        const rows = await admin<{ territoryPartnerMembers: { totalItems: number } }>(
            director,
            BY_TERRITORY,
            { t: territoryId },
        );
        expect(rows.data!.territoryPartnerMembers.totalItems).toBe(1);
    });

    it('the whole-company writer is refused a partner that already has a primary territory', async () => {
        const again = await admin(director, ADD, { t: territoryId, p: [partnerId] });
        expect(again.errors.join()).toMatch(/already have a primary territory/);
    });
});
