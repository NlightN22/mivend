import { afterAll, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';

const STOP = `mutation($id: ID!) { stopMarketingActivity(id: $id, reason: "access") { id } }`;
const PASSWORD = 'access-test-password';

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

afterAll(async () => {
    for (const id of created.administrators)
        await call(`mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, { id });
    for (const id of created.roles)
        await call(`mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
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
