import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';

const SAVE = `mutation($i: SaveApplicabilityScopeInput!) { saveApplicabilityScope(input: $i) { uuid } }`;
const READ = `query($u: String!) { applicabilityScope(uuid: $u) { uuid } }`;
const CHECK = `query($u: String!, $id: ID!) { checkApplicabilityScope(uuid: $u, subjectId: $id) { result } }`;
const FREEZE = `mutation($u: String!) { freezeApplicabilityScope(uuid: $u) { mode } }`;
const PREVIEW = `query($t: ScopeGroupInput!) { previewScope(subjectType: "counterparty", tree: $t) { total } }`;

const CREDIT_TREE = {
    operator: 'AND',
    criteria: [{ sliceKey: 'counterparty.creditLimit', operator: 'gt', value: 0 }],
};
const FORBIDDEN = /may not use this slice/i;

// A role with ManageCommercialScope but not ReadCounterpartyCredit reads no scope that uses the credit limit.
describe('commercial scope slice permissions on saved scopes', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'access-test-password';
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let root: string;
    let withoutCredit: string;
    let scopeUuid: string;

    const call = <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
        gqlOk<T>(base(), 'admin-api', query, variables, root);

    beforeAll(async () => {
        root = await staffToken('superadmin');
        const code = 'scope-no-credit';
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            {
                i: {
                    code,
                    description: code,
                    permissions: ['ManageCommercialScope', 'ReadCounterparty'],
                },
            },
        );
        created.roles.push(role.createRole.id);
        const email = `${code}@access.test`;
        const made = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Scope',
                    lastName: code,
                    emailAddress: email,
                    password,
                    roleIds: [role.createRole.id],
                },
            },
        );
        created.admins.push(made.createAdministrator.id);
        withoutCredit = await login(base(), 'admin-api', email, password);
        const saved = await admin<{ saveApplicabilityScope: { uuid: string } }>(root, SAVE, {
            i: {
                ownerType: 'rebate-program',
                ownerUuid: randomUUID(),
                subjectType: 'counterparty',
                tree: CREDIT_TREE,
            },
        });
        expect(saved.errors).toEqual([]);
        scopeUuid = saved.data!.saveApplicabilityScope.uuid;
    });

    afterAll(async () => {
        for (const id of created.admins)
            await call(`mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, { id });
        for (const id of created.roles)
            await call(`mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
    });

    it('refuses to preview, read, check, freeze or save a scope with a slice the role may not use', async () => {
        const subject = seed().counterparties['a-own'];
        const results = [
            await admin(withoutCredit, PREVIEW, { t: CREDIT_TREE }),
            await admin(withoutCredit, READ, { u: scopeUuid }),
            await admin(withoutCredit, CHECK, { u: scopeUuid, id: subject }),
            await admin(withoutCredit, FREEZE, { u: scopeUuid }),
            await admin(withoutCredit, SAVE, {
                i: {
                    ownerType: 'rebate-program',
                    ownerUuid: randomUUID(),
                    subjectType: 'counterparty',
                    tree: CREDIT_TREE,
                },
            }),
        ];
        for (const result of results) expect(result.errors.join()).toMatch(FORBIDDEN);
    });

    it('lets the same role use slices that need no further right, and the director read the scope', async () => {
        const plain = await admin(withoutCredit, PREVIEW, {
            t: { operator: 'AND', criteria: [{ sliceKey: 'all', operator: 'all' }] },
        });
        expect(plain.errors).toEqual([]);
        const director = await admin(await staffToken('director'), READ, { u: scopeUuid });
        expect(director.errors).toEqual([]);
    });
});
