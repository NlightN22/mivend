import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';

const PREVIEW = `query($s: String!, $t: ScopeGroupInput!) { previewScope(subjectType: $s, tree: $t) { total limited sample { subjectId } } }`;
const CHECK = `query($s: String!, $t: ScopeGroupInput!, $id: ID!) { checkScope(subjectType: $s, tree: $t, subjectId: $id) { result limited } }`;
const SAVE = `mutation($i: SaveApplicabilityScopeInput!) { saveApplicabilityScope(input: $i) { uuid } }`;
const SAVED_CHECK = `query($u: String!, $id: ID!) { checkApplicabilityScope(uuid: $u, subjectId: $id) { result limited } }`;
const LABELS = `query($k: String!, $ids: [String!]!) { scopeValueLabels(sliceKey: $k, ids: $ids) { id } }`;
const REGIONS = `query { scopeRegionOptions(search: "a") { id } }`;

const ALL = { operator: 'AND', criteria: [{ sliceKey: 'all', operator: 'all' }] };
const EMAIL = 'scope-limited@access.test';
const PASSWORD = 'access-test-password';

interface Preview {
    previewScope: { total: number; limited: boolean; sample: Array<{ subjectId: string }> };
}

const created = { role: '', administrator: '', grant: '' };

const call = async <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
    gqlOk<T>(
        inject('accessBaseUrl'),
        'admin-api',
        query,
        variables,
        await staffToken('superadmin'),
    );

// A role that may build scopes and sees names, but counterparties only as far as its own clients and grants.
async function limitedToken(): Promise<string> {
    return login(inject('accessBaseUrl'), 'admin-api', EMAIL, PASSWORD);
}

beforeAll(async () => {
    const role = await call<{ createRole: { id: string } }>(
        `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
        {
            i: {
                code: 'scope-limited',
                description: 'Scope builder with own visibility',
                permissions: ['ManageCommercialScope', 'ReadCounterparty', 'ReadPartners'],
            },
        },
    );
    created.role = role.createRole.id;
    const person = await call<{ createAdministrator: { id: string } }>(
        `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
        {
            i: {
                firstName: 'Scope',
                lastName: 'Limited',
                emailAddress: EMAIL,
                password: PASSWORD,
                roleIds: [created.role],
            },
        },
    );
    created.administrator = person.createAdministrator.id;
});

afterAll(async () => {
    if (created.grant) {
        await call(`mutation($id: ID!) { revokeVisibilityGrant(id: $id) { id } }`, {
            id: created.grant,
        });
    }
    await call(`mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, {
        id: created.administrator,
    });
    await call(`mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id: created.role });
});

describe('commercial scope shows only the records the caller may see', () => {
    it('without clients it counts, lists, checks and names nothing', async () => {
        const token = await limitedToken();
        const counterparty = seed().counterparties['a-own'];
        for (const subject of ['counterparty', 'partner', 'order']) {
            const result = await admin<Preview>(token, PREVIEW, { s: subject, t: ALL });
            expect(result.errors).toEqual([]);
            expect(result.data!.previewScope).toEqual({ total: 0, limited: true, sample: [] });
        }
        const check = await admin(token, CHECK, {
            s: 'counterparty',
            t: ALL,
            id: counterparty,
        });
        expect(check.errors.join()).toMatch(/Subject not found/);
        const labels = await admin<{ scopeValueLabels: unknown[] }>(token, LABELS, {
            k: 'counterparty.member',
            ids: [counterparty],
        });
        expect(labels.data!.scopeValueLabels).toEqual([]);
        const regions = await admin<{ scopeRegionOptions: unknown[] }>(token, REGIONS);
        expect(regions.errors).toEqual([]);
        expect(regions.data!.scopeRegionOptions).toEqual([]);

        const director = await staffToken('director');
        const saved = await admin<{ saveApplicabilityScope: { uuid: string } }>(director, SAVE, {
            i: {
                ownerType: 'rebate-program',
                ownerUuid: randomUUID(),
                subjectType: 'counterparty',
                tree: ALL,
            },
        });
        const hidden = await admin(token, SAVED_CHECK, {
            u: saved.data!.saveApplicabilityScope.uuid,
            id: counterparty,
        });
        expect(hidden.errors.join()).toMatch(/Subject not found/);
    });

    it('with a grant on one manager it shows exactly that manager clients', async () => {
        const grant = await call<{ grantManagerVisibility: { id: string } }>(
            `mutation($g: ID!, $m: ID!) { grantManagerVisibility(granteeAdministratorId: $g, managerAdministratorId: $m, reason: "access test") { id } }`,
            { g: created.administrator, m: seed().admins['manager-a'] },
        );
        created.grant = grant.grantManagerVisibility.id;
        const token = await limitedToken();
        const { counterparties } = seed();

        const result = await admin<Preview>(token, PREVIEW, { s: 'counterparty', t: ALL });
        const ids = result.data!.previewScope.sample.map(s => s.subjectId);
        expect(ids).toContain(counterparties['a-own']);
        expect(ids).not.toContain(counterparties['b-own']);
        expect(result.data!.previewScope.total).toBe(ids.length);

        const labels = await admin<{ scopeValueLabels: Array<{ id: string }> }>(token, LABELS, {
            k: 'counterparty.member',
            ids: [counterparties['a-own'], counterparties['b-own']],
        });
        expect(labels.data!.scopeValueLabels).toEqual([{ id: counterparties['a-own'] }]);

        const orders = await admin<Preview>(token, PREVIEW, { s: 'order', t: ALL });
        expect(orders.errors).toEqual([]);
    });

    it('a caller with the whole company scope is not limited', async () => {
        const director = await staffToken('director');
        const result = await admin<Preview>(director, PREVIEW, { s: 'counterparty', t: ALL });
        expect(result.data!.previewScope.limited).toBe(false);
        const ids = result.data!.previewScope.sample.map(s => s.subjectId);
        expect(ids).toContain(seed().counterparties['b-own']);
    });
});
