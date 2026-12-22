import { afterAll, beforeAll, describe, expect, it, inject } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';

const CREATE = `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }`;

// Every case is a refusal, so none depends on which seed counterparties already have a partner.
const input = (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
    counterpartyId: seed().counterparties['a-free'],
    responsibleAdministratorId: seed().admins['head-a'],
    ...extra,
});

describe('manual partner creation access', () => {
    it('lets a CreatePartner holder without EditPartners past the permission gate', async () => {
        const result = await admin(await staffToken('manager-a'), CREATE, { i: input() });
        expect(result.errors.join()).not.toMatch(DENIED);
        expect(result.errors.join()).toMatch(/No Counterparty/i);
    });

    describe('a ReadPartners holder with neither EditPartners nor CreatePartner', () => {
        const baseUrl = (): string => inject('accessBaseUrl');
        const email = 'partners-read-only@access.test';
        const password = 'partners-read-only-pass-1';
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
                        code: 'probe-partners-read-only',
                        description: 'reads partners only',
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
                        lastName: 'ReadOnly',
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

        it('is denied', async () => {
            const result = await admin(token, CREATE, { i: input() });
            expect(result.errors.join()).toMatch(DENIED);
        });
    });

    it('refuses a counterparty outside the editor scope', async () => {
        const result = await admin(await staffToken('head-a'), CREATE, {
            i: input({ counterpartyId: seed().counterparties['b-own'] }),
        });
        expect(result.errors).not.toEqual([]);
    });

    it('refuses a site outside the editor scope', async () => {
        const result = await admin(await staffToken('head-a'), CREATE, {
            i: input({ siteIds: [seed().points['b-own']] }),
        });
        expect(result.errors).not.toEqual([]);
    });

    it('refuses a creation without the responsible manager', async () => {
        const result = await admin(await staffToken('head-a'), CREATE, {
            i: input({ responsibleAdministratorId: null }),
        });
        expect(result.errors.join()).toMatch(/responsible manager is required/i);
    });

    it('refuses a responsible manager outside the editor team', async () => {
        const result = await admin(await staffToken('head-a'), CREATE, {
            i: input({ responsibleAdministratorId: seed().admins['manager-b'] }),
        });
        expect(result.errors.join()).toMatch(/outside your team/i);
    });
});
