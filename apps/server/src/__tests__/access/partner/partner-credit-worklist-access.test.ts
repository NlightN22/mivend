import { afterAll, beforeAll, describe, expect, it, inject } from 'vitest';

import { DENIED, admin, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { SEED_PARTNER_NAME } from '../seed/partner-seed';

const GAPS = `query { creditTermGaps(take: 50) { totalItems items { id partnerId gapCode } } }`;
const SUMMARY = `query($id: ID!) { partnerCreditSummary(partnerId: $id) { level limit used available } }`;
const FIND = `query($n: String!) { partners(options: { take: 1, filter: { name: { eq: $n } } }) { items { id } } }`;
type Gaps = { creditTermGaps: { totalItems: number; items: Array<{ id: string }> } };

describe('partner credit worklist and summary access', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'partner-credit-worklist-pass-1';
    const suffix = Math.random().toString(36).slice(2, 10);
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let root: string;
    let partnerId: string;

    async function actor(label: string, permissions: string[]): Promise<string> {
        const code = `probe-credit-worklist-${label}-${suffix}`;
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
                    firstName: 'Credit',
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

    it('refuses ReadPartners without ReadCounterpartyCredit on both reads', async () => {
        const token = await actor('partners-only', ['ReadPartners']);
        expect((await admin(token, GAPS)).errors.join()).toMatch(DENIED);
        expect((await admin(token, SUMMARY, { id: partnerId })).errors.join()).toMatch(DENIED);
    });

    it('refuses ReadCounterpartyCredit without ReadPartners on both reads', async () => {
        const token = await actor('credit-only', ['ReadCounterpartyCredit']);
        expect((await admin(token, GAPS)).errors.join()).toMatch(DENIED);
        expect((await admin(token, SUMMARY, { id: partnerId })).errors.join()).toMatch(DENIED);
    });

    it('answers a holder of both rights, and the summary names the figures the check uses', async () => {
        const token = await actor('both', ['ReadPartners', 'ReadCounterpartyCredit']);
        const gaps = await admin<Gaps>(token, GAPS);
        expect(gaps.errors).toEqual([]);
        const summary = await admin<{
            partnerCreditSummary: { limit: number; used: number; available: number } | null;
        }>(token, SUMMARY, { id: partnerId });
        expect(summary.errors).toEqual([]);
        const root1 = await admin<typeof summary.data>(root, SUMMARY, { id: partnerId });
        expect(summary.data!.partnerCreditSummary).toEqual(root1.data!.partnerCreditSummary);
    });

    it('a partner that does not exist answers null, never an error', async () => {
        const token = await actor('both-missing', ['ReadPartners', 'ReadCounterpartyCredit']);
        const result = await admin<{ partnerCreditSummary: unknown }>(token, SUMMARY, {
            id: '999999999',
        });
        expect(result.errors).toEqual([]);
        expect(result.data!.partnerCreditSummary).toBeNull();
    });

    it('every staff holder lists a subset of what the whole-company reader lists', async () => {
        const ofRoot = await admin<Gaps>(root, GAPS);
        expect(ofRoot.errors).toEqual([]);
        const all = new Set(ofRoot.data!.creditTermGaps.items.map(i => i.id));
        for (const key of ['manager-a', 'manager-b', 'head-a', 'director'] as const) {
            const result = await admin<Gaps>(await staffToken(key), GAPS);
            if (result.errors.length) {
                expect(result.errors.join(), key).toMatch(DENIED);
                continue;
            }
            for (const item of result.data!.creditTermGaps.items)
                expect(all.has(item.id), key).toBe(true);
        }
    });
});
