import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { admin, DENIED, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';

const REQUESTS: Array<[string, string]> = [
    [
        'commercialPolicyVersions',
        `query { commercialPolicyVersions(kind: "limit") { totalItems } }`,
    ],
    ['commercialPolicy', `query { commercialPolicy(uuid: "x") { uuid } }`],
    [
        'publishCommercialPolicy',
        `mutation { publishCommercialPolicy(uuid: "x", expectedRevision: 1) { uuid } }`,
    ],
    ['retireCommercialPolicy', `mutation { retireCommercialPolicy(uuid: "x") { uuid } }`],
    [
        'saveCommercialPolicyDraft',
        `mutation { saveCommercialPolicyDraft(input: { kind: "limit", name: "x", validFrom: "2030-01-01", validTo: "2030-02-01", precedence: 1,
            scope: { customerKind: "all", customerIds: [], productKind: "all", facetValueIds: [] }, rules: {} }) { uuid } }`,
    ],
];

describe('commercial policy API permissions', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'access-test-password';
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let root: string;
    let none: string;
    let scoper: string;
    let settings: string;

    const call = <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
        gqlOk<T>(base(), 'admin-api', query, variables, root);

    async function actorWith(code: string, permissions: string[]): Promise<string> {
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            { i: { code, description: code, permissions } },
        );
        created.roles.push(role.createRole.id);
        const email = `${code}@access.test`;
        const made = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Policy',
                    lastName: code,
                    emailAddress: email,
                    password,
                    roleIds: [role.createRole.id],
                },
            },
        );
        created.admins.push(made.createAdministrator.id);
        return login(base(), 'admin-api', email, password);
    }

    beforeAll(async () => {
        root = await staffToken('superadmin');
        none = await actorWith('policy-none', ['ReadCatalog']);
        scoper = await actorWith('policy-scope', ['ManageCommercialScope']);
        settings = await actorWith('policy-settings', ['ManageCommercialSettings']);
    });

    afterAll(async () => {
        for (const id of created.admins)
            await call(`mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, { id });
        for (const id of created.roles)
            await call(`mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
    });

    it.each(REQUESTS)('refuses %s without the settings right', async (_name, query) => {
        for (const token of [none, scoper]) {
            expect((await admin(token, query)).errors.join()).toMatch(DENIED);
        }
    });

    it.each(REQUESTS)('lets the settings right reach %s', async (_name, query) => {
        expect((await admin(settings, query)).errors.join()).not.toMatch(DENIED);
    });

    // The scope pickers of the policy form rely on this; it offers a kind only with the directory right.
    it.each([
        ['partners', `query { partners(options: { take: 1 }) { totalItems } }`],
        [
            'counterparty groups',
            `query { counterpartyFilterSuggestions(field: "shortName", prefix: "a", group: true) }`,
        ],
        ['property values', `query { facets(options: { take: 1 }) { totalItems } }`],
    ])('does not let the settings right search %s', async (_name, query) => {
        expect((await admin(settings, query)).errors.join()).toMatch(DENIED);
    });
});
