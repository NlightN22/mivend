import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DENIED, staffToken } from '../harness/actors';
import { gql, login } from '../harness/graphql';
import { gqlOk } from '../harness/graphql';

const RESOLVE = `mutation($i: PrimaryResolutionInput!) { resolveDualSegmentPrimaryTerritories(input: $i) { confirmationToken } }`;

// Superadmin only: a role holding every territory right is refused, even with a valid token.
describe('resolveDualSegmentPrimaryTerritories', () => {
    const base = (): string => inject('accessBaseUrl');
    const suffix = Math.random().toString(36).slice(2, 10);
    const created: { role?: string; admin?: string } = {};
    let root: string;
    let editor: string;

    beforeAll(async () => {
        root = await staffToken('superadmin');
        const code = `probe-primary-resolution-${suffix}`;
        const call = <T>(q: string, v?: Record<string, unknown>): Promise<T> =>
            gqlOk<T>(base(), 'admin-api', q, v, root);
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            {
                i: {
                    code,
                    description: code,
                    permissions: ['ReadTerritories', 'EditTerritories', 'ReadPartners'],
                },
            },
        );
        created.role = role.createRole.id;
        const email = `${code}@access.test`;
        const account = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Resolution',
                    lastName: 'Probe',
                    emailAddress: email,
                    password: 'access-test-password',
                    roleIds: [created.role],
                },
            },
        );
        created.admin = account.createAdministrator.id;
        editor = await login(base(), 'admin-api', email, 'access-test-password');
    });

    afterAll(async () => {
        const call = (q: string, v: Record<string, unknown>): Promise<unknown> =>
            gqlOk(base(), 'admin-api', q, v, root);
        if (created.admin)
            await call(`mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, {
                id: created.admin,
            });
        if (created.role)
            await call(`mutation($id: ID!) { deleteRole(id: $id) { result } }`, {
                id: created.role,
            });
    });

    it('refuses a non-superadmin even with a valid confirmation token', async () => {
        const dry = await gqlOk<{
            resolveDualSegmentPrimaryTerritories: { confirmationToken: string };
        }>(base(), 'admin-api', RESOLVE, { i: { dryRun: true } }, root);
        const token = dry.resolveDualSegmentPrimaryTerritories.confirmationToken;
        for (const input of [{ dryRun: true }, { dryRun: false, confirmationToken: token }]) {
            const res = await gql(base(), 'admin-api', RESOLVE, { i: input }, editor);
            expect(JSON.stringify(res.errors ?? res)).toMatch(DENIED);
        }
    });
});
