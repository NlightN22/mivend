import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { testDbConnection } from '../harness/test-database';
import { PRICE_TYPES } from '../seed/fixture-plan';

const CREATE = `mutation($i: CreateMarketingActivityInput!) { createMarketingActivity(input: $i) { id scope } }`;
const STOP = `mutation($id: ID!) { stopMarketingActivity(id: $id, reason: "access") { id } }`;
const PASSWORD = 'access-test-password';
const DAY = 24 * 3600 * 1000;

const created = { roles: [] as string[], administrators: [] as string[] };

const call = async <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
    gqlOk<T>(
        inject('accessBaseUrl'),
        'admin-api',
        query,
        variables,
        await staffToken('superadmin'),
    );

async function person(email: string, roleId: string): Promise<string> {
    const made = await call<{ createAdministrator: { id: string } }>(
        `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
        {
            i: {
                firstName: 'Activity',
                lastName: email,
                emailAddress: email,
                password: PASSWORD,
                roleIds: [roleId],
            },
        },
    );
    created.administrators.push(made.createAdministrator.id);
    return login(inject('accessBaseUrl'), 'admin-api', email, PASSWORD);
}

async function withRole(code: string, permissions: string[]): Promise<string> {
    const role = await call<{ createRole: { id: string } }>(
        `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
        { i: { code, description: code, permissions } },
    );
    created.roles.push(role.createRole.id);
    return person(`${code}@access.test`, role.createRole.id);
}

// Staff ERP ids come from the ERP import only; the throwaway access database takes it directly.
async function setErpId(email: string): Promise<void> {
    const db = new Client({ ...testDbConnection(), database: inject('accessDatabase') });
    await db.connect();
    try {
        await db.query(
            `UPDATE administrator SET "customFieldsErpid" = $1 WHERE "emailAddress" = $2`,
            ['access-emp-marketer', email],
        );
    } finally {
        await db.end();
    }
}

afterAll(async () => {
    for (const id of created.administrators)
        await call(`mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, { id });
    for (const id of created.roles)
        await call(`mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
});

describe('a marketer without a branch', () => {
    let marketer: string;

    beforeAll(async () => {
        const roles = await call<{ roles: { items: { id: string }[] } }>(
            `query { roles(options: { filter: { code: { eq: "marketer" } } }) { items { id } } }`,
        );
        const email = 'activity-marketer@access.test';
        marketer = await person(email, roles.roles.items[0].id);
        await setErpId(email);
    });

    it('picks customer price types, never confidential ones', async () => {
        const result = await admin<{ priceTypeCodes: string[] }>(marketer, `{ priceTypeCodes }`);
        expect(result.errors).toEqual([]);
        expect(result.data!.priceTypeCodes).toEqual(
            expect.arrayContaining([PRICE_TYPES.a, PRICE_TYPES.b]),
        );
        expect(result.data!.priceTypeCodes).not.toContain(PRICE_TYPES.purchase);
    });

    it('creates an activity for everyone', async () => {
        const result = await admin<{ createMarketingActivity: { scope: string } }>(
            marketer,
            CREATE,
            {
                i: {
                    title: 'access marketer activity',
                    priceTypeCode: PRICE_TYPES.a,
                    facetCode: 'group',
                    facetValueCode: 'group-a',
                    percent: 1,
                    periodFrom: new Date().toISOString(),
                    periodTo: new Date(Date.now() + 30 * DAY).toISOString(),
                    justification: 'access-marketer-activity',
                },
            },
        );
        expect(result.errors).toEqual([]);
        expect(result.data!.createMarketingActivity.scope).toBe('all');
    });
});

describe('stopping a marketing activity', () => {
    it('needs ManageMarketingActivity, the grant request right is not enough', async () => {
        const requester = await withRole('activity-requester', [
            'ReadCatalog',
            'RequestDiscountGrantApproval',
        ]);
        const refused = await admin(requester, STOP, { id: '999999' });
        expect(refused.errors.join()).toMatch(DENIED);

        const manager = await withRole('activity-manager', [
            'ReadCatalog',
            'ManageMarketingActivity',
        ]);
        const reached = await admin(manager, STOP, { id: '999999' });
        expect(reached.errors.join()).not.toMatch(DENIED);
        expect(reached.errors.join()).toMatch(/MarketingActivity|not found|could be found/i);
    });
});
