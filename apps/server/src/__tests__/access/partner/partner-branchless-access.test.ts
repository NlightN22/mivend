import { afterAll, beforeAll, describe, expect, it, inject } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';

const BRANCHLESS = `{ counterpartiesWithoutBranch(take: 50) { totalItems items { counterpartyId erpId partnerId responsibleName } } }`;

type Worklist = {
    counterpartiesWithoutBranch: { totalItems: number; items: { counterpartyId: string }[] };
};

// Read-only and creates nothing; the scope proof for a populated list is the real-Postgres int test.
describe('counterparties without a branch', () => {
    it('a linked reader gets nothing beyond the counterparties it sees', async () => {
        const list = async (key: 'operator-a' | 'superadmin') => {
            const result = await admin<Worklist>(await staffToken(key), BRANCHLESS);
            expect(result.errors).toEqual([]);
            return result.data!.counterpartiesWithoutBranch.items.map(i => i.counterpartyId);
        };
        const all = await list('superadmin');
        const own = await list('operator-a');
        expect(own.filter(id => !all.includes(id))).toEqual([]);
        expect(own).not.toContain(String(seed().counterparties['b-team']));
    });

    it('every ReadPartners holder gets a list inside the scope of the whole-company reader', async () => {
        const ids = async (
            key: 'manager-a' | 'manager-b' | 'head-a' | 'director' | 'superadmin',
        ) => {
            const result = await admin<Worklist>(await staffToken(key), BRANCHLESS);
            expect(result.errors).toEqual([]);
            return new Set(
                result.data!.counterpartiesWithoutBranch.items.map(i => i.counterpartyId),
            );
        };
        const all = await ids('director');
        expect(await ids('superadmin')).toEqual(all);
        for (const key of ['manager-a', 'manager-b', 'head-a'] as const)
            for (const id of await ids(key)) expect(all.has(id)).toBe(true);
    });

    describe('a ReadPartners holder without ReadCounterparty', () => {
        const baseUrl = (): string => inject('accessBaseUrl');
        const email = 'branchless-partners-only@access.test';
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
                        code: 'probe-branchless-partners-only',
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
            const result = await admin(token, BRANCHLESS);
            expect(result.errors.join()).toMatch(DENIED);
        });
    });
});
