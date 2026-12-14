import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { admin, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';

const REFUSED = 'COMMERCIAL_POLICY_SCOPE_REFUSED';
const SAVE = `mutation($input: SaveCommercialPolicyDraftInput!) {
    saveCommercialPolicyDraft(input: $input) { uuid versions { revision } }
}`;

interface Saved {
    saveCommercialPolicyDraft: { uuid: string; versions: Array<{ revision: number }> };
}
interface Scope {
    partners?: string[];
    groups?: string[];
    facetValues?: string[];
}

describe('commercial policy scope ids', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'access-test-password';
    const created: { admins: string[]; roles: string[]; facets: string[] } = {
        admins: [],
        roles: [],
        facets: [],
    };
    let root: string;
    let settings: string;
    let catalog: string;
    let ownPartners: string;
    let partner: string;
    let facetValue: string;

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
                    firstName: 'Scope',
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

    const save = (
        token: string,
        scope: Scope,
        target: { uuid: string; expectedRevision: number } | null = null,
    ): ReturnType<typeof admin<Saved>> =>
        admin<Saved>(token, SAVE, {
            input: {
                ...target,
                kind: 'limit',
                name: 'Scope access',
                validFrom: '2030-01-01',
                validTo: '2030-02-01',
                precedence: 0,
                scope: {
                    customerKind: scope.partners
                        ? 'partners'
                        : scope.groups
                          ? 'counterparty-groups'
                          : 'all',
                    customerIds: scope.partners ?? scope.groups ?? [],
                    productKind: scope.facetValues ? 'facet-values' : 'all',
                    facetValueIds: scope.facetValues ?? [],
                },
                rules: { type: 'rate-cap', percent: 10 },
            },
        });

    beforeAll(async () => {
        root = await staffToken('superadmin');
        settings = await actorWith('scope-settings', ['ManageCommercialSettings']);
        catalog = await actorWith('scope-catalog', ['ManageCommercialSettings', 'ReadCatalog']);
        ownPartners = await actorWith('scope-partners', [
            'ManageCommercialSettings',
            'ReadPartners',
        ]);
        const found = await call<{ partners: { items: Array<{ uuid: string }> } }>(
            '{ partners(options: { take: 1 }) { items { uuid } } }',
        );
        partner = found.partners.items[0].uuid;
        const facet = await call<{ createFacet: { id: string; values: Array<{ id: string }> } }>(
            `mutation($i: CreateFacetInput!) { createFacet(input: $i) { id values { id } } }`,
            {
                i: {
                    code: 'scope-access',
                    isPrivate: false,
                    translations: [{ languageCode: 'en', name: 'Scope access' }],
                    values: [
                        {
                            code: 'scope-access-value',
                            translations: [{ languageCode: 'en', name: 'Value' }],
                        },
                    ],
                },
            },
        );
        created.facets.push(facet.createFacet.id);
        facetValue = facet.createFacet.values[0].id;
    });

    afterAll(async () => {
        for (const id of created.facets)
            await call(`mutation($id: ID!) { deleteFacet(id: $id, force: true) { result } }`, {
                id,
            });
        for (const id of created.admins)
            await call(`mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, { id });
        for (const id of created.roles)
            await call(`mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
    });

    it('answers a real and an unknown id alike without the read right', async () => {
        const scopes: Scope[] = [
            { partners: [partner] },
            { partners: [randomUUID()] },
            { groups: ['no-such-group'] },
            { facetValues: [facetValue] },
            { facetValues: ['999999999'] },
        ];
        for (const scope of scopes) {
            const result = await save(settings, scope);
            expect(result.errors).toEqual([REFUSED]);
        }
    });

    it('resolves an id of a directory the caller reads', async () => {
        expect((await save(catalog, { facetValues: [facetValue] })).errors).toEqual([]);
    });

    it('refuses a partner outside the caller partner scope like an unknown one', async () => {
        for (const uuid of [partner, randomUUID()]) {
            expect((await save(ownPartners, { partners: [uuid] })).errors).toEqual([REFUSED]);
        }
    });

    it('keeps the saved entries and refuses added ones', async () => {
        const first = await save(root, { partners: [partner] });
        const { uuid, versions } = first.data!.saveCommercialPolicyDraft;
        const target = { uuid, expectedRevision: versions[0].revision };

        const added = await save(
            settings,
            { partners: [partner], facetValues: [facetValue] },
            target,
        );
        expect(added.errors).toEqual([REFUSED]);
        expect((await save(settings, { partners: [partner] }, target)).errors).toEqual([]);
    });
});
