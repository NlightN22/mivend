import { afterAll, beforeAll, describe, expect, it, inject } from 'vitest';

import { DENIED, admin, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { SEED_PARTNER_NAME } from '../seed/partner-seed';

const SUMMARY = `query($ids: [ID!]!) { partnerCommitmentSummaries(partnerIds: $ids) { partnerId worstState counts { unknown } partiallyVisible } }`;
const FIND = `query($n: String!) { partners(options: { take: 1, filter: { name: { eq: $n } } }) { items { id } } }`;

// Written, not run yet: needs a seeded commitment on a partner counterparty to assert a non-empty answer.
describe('partner commitment summaries', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'partner-commitment-summary-pass-1';
    const suffix = Math.random().toString(36).slice(2, 10);
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let root: string;
    let partnerId: string;

    async function actor(label: string, permissions: string[]): Promise<string> {
        const code = `probe-partner-commitments-${label}-${suffix}`;
        const call = <T>(query: string, variables: Record<string, unknown>): Promise<T> =>
            gqlOk<T>(base(), 'admin-api', query, variables, root);
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            { i: { code, description: code, permissions } },
        );
        created.roles.push(role.createRole.id);
        await call(
            `mutation($r: String!, $c: String!) { setRoleAccessScopeConfig(roleCode: $r, accessScopeConfig: $c) }`,
            { r: code, c: JSON.stringify({ partner: 'all', counterparty: 'all' }) },
        );
        const email = `${code}@access.test`;
        const account = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Commitments',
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

    it('refuses a ReadPartners holder without ReadCounterparty', async () => {
        const token = await actor('partners-only', ['ReadPartners']);
        const result = await admin(token, SUMMARY, { ids: [partnerId] });
        expect(result.errors.join()).toMatch(DENIED);
    });

    it('refuses a ReadCounterparty holder without ReadPartners', async () => {
        const token = await actor('counterparty-only', ['ReadCounterparty']);
        const result = await admin(token, SUMMARY, { ids: [partnerId] });
        expect(result.errors.join()).toMatch(DENIED);
    });

    it('answers a holder of both rights without errors', async () => {
        const token = await actor('both', ['ReadPartners', 'ReadCounterparty']);
        const result = await admin<{ partnerCommitmentSummaries: Array<{ partnerId: string }> }>(
            token,
            SUMMARY,
            { ids: [partnerId] },
        );
        expect(result.errors).toEqual([]);
        expect(Array.isArray(result.data!.partnerCommitmentSummaries)).toBe(true);
    });

    it('refuses an invalid id and more than 50 ids', async () => {
        const token = await actor('bounds', ['ReadPartners', 'ReadCounterparty']);
        const bad = await admin(token, SUMMARY, { ids: ['abc'] });
        expect(bad.errors[0]).toMatch(/invalid id/i);
        const ids = Array.from({ length: 51 }, (_, i) => String(i + 1));
        const many = await admin(token, SUMMARY, { ids });
        expect(many.errors[0]).toMatch(/too large/i);
    });
});
