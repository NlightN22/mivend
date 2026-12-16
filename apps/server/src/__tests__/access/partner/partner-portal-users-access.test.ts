import { afterAll, beforeAll, describe, expect, it, inject } from 'vitest';

import { DENIED, admin, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { SEED_PARTNER_NAME } from '../seed/partner-seed';

const PORTAL_USERS = `query($id: ID!) { partnerPortalUsers(partnerId: $id, take: 5) { totalItems items { counterpartyId userCount users { phoneNumber lastLoginAt } } } }`;
const FIND = `query($n: String!) { partners(options: { take: 1, filter: { name: { eq: $n } } }) { items { id } } }`;

describe('partner portal users', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'partner-portal-users-pass-1';
    const suffix = Math.random().toString(36).slice(2, 10);
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let root: string;
    let partnerId: string;

    async function actor(label: string, permissions: string[]): Promise<string> {
        const code = `probe-portal-users-${label}-${suffix}`;
        const call = <T>(query: string, variables: Record<string, unknown>): Promise<T> =>
            gqlOk<T>(base(), 'admin-api', query, variables, root);
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            { i: { code, description: code, permissions } },
        );
        created.roles.push(role.createRole.id);
        await call(
            `mutation($r: String!, $c: String!) { setRoleAccessScopeConfig(roleCode: $r, accessScopeConfig: $c) }`,
            { r: code, c: JSON.stringify({ partner: 'all' }) },
        );
        const email = `${code}@access.test`;
        const account = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Portal',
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
        const found = await admin<{ partners: { items: { id: string }[] } }>(root, FIND, {
            n: SEED_PARTNER_NAME,
        });
        partnerId = found.data!.partners.items[0].id;
    });

    afterAll(async () => {
        for (const id of created.admins)
            await admin(root, `mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, {
                id,
            });
        for (const id of created.roles)
            await admin(root, `mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
    });

    it('a ReadPartners holder without ManageCounterpartyPortalAccess is refused', async () => {
        const token = await actor('plain', ['ReadPartners']);
        const result = await admin(token, PORTAL_USERS, { id: partnerId });
        expect(result.errors.join()).toMatch(DENIED);
    });

    it('a holder of ReadPartners and ManageCounterpartyPortalAccess gets a result', async () => {
        const token = await actor('manage', ['ReadPartners', 'ManageCounterpartyPortalAccess']);
        const result = await admin<{ partnerPortalUsers: { totalItems: number } }>(
            token,
            PORTAL_USERS,
            { id: partnerId },
        );
        expect(result.errors).toEqual([]);
        expect(result.data!.partnerPortalUsers.totalItems).toBeGreaterThanOrEqual(0);
    });

    it('phone and last login are refused without ManageCounterpartyPortalAccess', async () => {
        const token = await actor('phone', ['ReadPartners']);
        const result = await admin(token, PORTAL_USERS, { id: partnerId });
        expect(result.errors.join()).toMatch(DENIED);
    });
});
