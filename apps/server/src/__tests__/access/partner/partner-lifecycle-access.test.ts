import { afterAll, beforeAll, describe, expect, it, inject } from 'vitest';

import { DENIED, admin, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { SEED_PARTNER_NAME } from '../seed/partner-seed';

const STATES = `query($ids: [ID!]!) { partnerLifecycleStates(partnerIds: $ids) { partnerId state } }`;
const TRANSITIONS = `query($id: ID!) { partnerLifecycleTransitions(partnerId: $id) { totalItems items { id toState } } }`;
const REASONS = `query { partnerLifecycleReasons { code } }`;
const RECORD = `mutation($i: PartnerLifecycleRecordInput!) { recordPartnerLifecycle(input: $i) { id } }`;
const REFRESH = `mutation { refreshPartnerLifecycle { outcome partners } }`;
const FIND = `query($n: String!) { partners(options: { take: 1, filter: { name: { eq: $n } } }) { items { id } } }`;

describe('partner lifecycle rights', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'partner-lifecycle-pass-1';
    const suffix = Math.random().toString(36).slice(2, 10);
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let root: string;
    let partnerId: string;

    async function actor(label: string, permissions: string[]): Promise<string> {
        const code = `probe-partner-lifecycle-${label}-${suffix}`;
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
                    firstName: 'Lifecycle',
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

    it('refuses every read without ReadPartners', async () => {
        const token = await actor('nobody', ['ReadCountry']);
        for (const [query, variables] of [
            [STATES, { ids: [partnerId] }],
            [TRANSITIONS, { id: partnerId }],
            [REASONS, {}],
        ] as const) {
            const result = await admin(token, query, variables);
            expect(result.errors.join()).toMatch(DENIED);
        }
    });

    it('lets a ReadPartners holder read but not record or refresh', async () => {
        const token = await actor('reader', ['ReadPartners']);
        const states = await admin<{ partnerLifecycleStates: unknown[] }>(token, STATES, {
            ids: [partnerId],
        });
        expect(states.errors).toEqual([]);
        const reasons = await admin<{ partnerLifecycleReasons: unknown[] }>(token, REASONS, {});
        expect(reasons.errors).toEqual([]);
        expect(Array.isArray(reasons.data!.partnerLifecycleReasons)).toBe(true);
        const record = await admin(token, RECORD, {
            i: { transitionId: '1', reasonCode: 'other' },
        });
        expect(record.errors.join()).toMatch(DENIED);
        expect((await admin(token, REFRESH, {})).errors.join()).toMatch(DENIED);
    });

    it('lets an editor reach the record but refuses an unknown transition, and refresh needs the structure right', async () => {
        const token = await actor('editor', ['ReadPartners', 'EditPartners']);
        const record = await admin(token, RECORD, {
            i: { transitionId: '2147483000', reasonCode: 'other' },
        });
        expect(record.errors.join()).not.toMatch(DENIED);
        expect(record.errors.length).toBeGreaterThan(0);
        expect((await admin(token, REFRESH, {})).errors.join()).toMatch(DENIED);
    });

    it('refuses more than 200 ids and a bad id', async () => {
        const token = await actor('bounds', ['ReadPartners']);
        const bad = await admin(token, STATES, { ids: ['abc'] });
        expect(bad.errors[0]).toMatch(/invalid id/i);
        const ids = Array.from({ length: 201 }, (_, i) => String(i + 1));
        const many = await admin(token, STATES, { ids });
        expect(many.errors[0]).toMatch(/too many/i);
    });
});
