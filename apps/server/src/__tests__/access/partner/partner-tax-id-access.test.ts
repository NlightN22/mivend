import { afterAll, beforeAll, describe, expect, it, inject } from 'vitest';

import { DENIED, admin, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { asRoleWithoutPartners } from '../harness/without-partners';

const WORKLIST = `{ counterpartiesWithoutTaxId(take: 50) { totalItems items { counterpartyId erpId reason } } }`;

type Worklist = {
    counterpartiesWithoutTaxId: { totalItems: number; items: { counterpartyId: string }[] };
};

// Read-only and creates nothing; the seed holds no invalid tax id, so the scope proof is the real-Postgres int test.
describe('counterparties without a valid tax id', () => {
    it('a role without ReadPartners is refused', async () => {
        await asRoleWithoutPartners(async token => {
            const result = await admin(token, WORKLIST);
            expect(result.errors.join()).toMatch(DENIED);
        });
    });

    it('every ReadPartners holder gets a list inside the scope of the whole-company reader', async () => {
        const ids = async (
            key: 'manager-a' | 'manager-b' | 'head-a' | 'director' | 'superadmin',
        ) => {
            const result = await admin<Worklist>(await staffToken(key), WORKLIST);
            expect(result.errors).toEqual([]);
            return new Set(
                result.data!.counterpartiesWithoutTaxId.items.map(i => i.counterpartyId),
            );
        };
        const all = await ids('director');
        expect(await ids('superadmin')).toEqual(all);
        for (const key of ['manager-a', 'manager-b', 'head-a'] as const)
            for (const id of await ids(key)) expect(all.has(id)).toBe(true);
    });

    describe('a ReadPartners holder without ReadCounterparty', () => {
        const baseUrl = (): string => inject('accessBaseUrl');
        const email = 'partners-only@access.test';
        const password = 'partners-only-pass-1';
        const created: { roleId?: string; adminId?: string } = {};
        let token: string;

        beforeAll(async () => {
            const superadmin = await staffToken('superadmin');
            const role = await gqlOk<{ createRole: { id: string } }>(
                baseUrl(),
                'admin-api',
                `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
                {
                    i: {
                        code: 'probe-partners-only',
                        description: 'partners without counterparties',
                        permissions: ['ReadPartners'],
                    },
                },
                superadmin,
            );
            created.roleId = role.createRole.id;
            const account = await gqlOk<{ createAdministrator: { id: string } }>(
                baseUrl(),
                'admin-api',
                `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
                {
                    i: {
                        firstName: 'Partners',
                        lastName: 'Only',
                        emailAddress: email,
                        password,
                        roleIds: [role.createRole.id],
                    },
                },
                superadmin,
            );
            created.adminId = account.createAdministrator.id;
            token = await login(baseUrl(), 'admin-api', email, password);
        });

        afterAll(async () => {
            const superadmin = await staffToken('superadmin');
            if (created.adminId)
                await admin(
                    superadmin,
                    `mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`,
                    { id: created.adminId },
                );
            if (created.roleId)
                await admin(superadmin, `mutation($id: ID!) { deleteRole(id: $id) { result } }`, {
                    id: created.roleId,
                });
        });

        it('is refused the worklist', async () => {
            const result = await admin(token, WORKLIST);
            expect(result.errors.join()).toMatch(DENIED);
        });
    });
});
