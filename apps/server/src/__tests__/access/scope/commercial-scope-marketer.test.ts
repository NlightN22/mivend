import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { PRICE_TYPES } from '../seed/fixture-plan';

const PREVIEW = `query($s: String!, $t: ScopeGroupInput!) { previewScope(subjectType: $s, tree: $t) { total limited sample { subjectId } } }`;
const CHECK = `query($s: String!, $t: ScopeGroupInput!, $id: ID!) { checkScope(subjectType: $s, tree: $t, subjectId: $id) { result } }`;
const SAVE = `mutation($i: SaveApplicabilityScopeInput!) { saveApplicabilityScope(input: $i) { uuid } }`;
const READ = `query($u: String!) { applicabilityScope(uuid: $u) { uuid } }`;
const SAVED_CHECK = `query($u: String!, $id: ID!) { checkApplicabilityScope(uuid: $u, subjectId: $id) { result } }`;
const LABELS = `query($k: String!, $ids: [String!]!) { scopeValueLabels(sliceKey: $k, ids: $ids) { id } }`;
const VALUES = `query($k: String!) { scopeValueOptions(sliceKey: $k, search: "") { id label } }`;
const REGISTRY = `query($o: DiscountRegistryListOptions) { discountRegistryPage(options: $o) { totalItems items { partnerIds partnerNames justification } } }`;

const ALL = { operator: 'AND', criteria: [{ sliceKey: 'all', operator: 'all' }] };
const only = (sliceKey: string, id: string): object => ({
    operator: 'AND',
    criteria: [{ sliceKey, operator: 'in', value: [id] }],
});
const PASSWORD = 'access-test-password';

interface Preview {
    previewScope: { total: number; limited: boolean; sample: unknown[] };
}
interface Registry {
    discountRegistryPage: {
        totalItems: number;
        items: Array<{ partnerIds: string[] | null; partnerNames: string | null }>;
    };
}

const created = { roles: [] as string[], administrators: [] as string[] };
let marketer: string;
let reader: string;
let director: string;

const call = async <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
    gqlOk<T>(
        inject('accessBaseUrl'),
        'admin-api',
        query,
        variables,
        await staffToken('superadmin'),
    );

async function person(email: string, roleId: string): Promise<string> {
    const made = await call<{ createAdministrator: { id: string } }>(
        `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
        {
            i: {
                firstName: 'Scope',
                lastName: email,
                emailAddress: email,
                password: PASSWORD,
                roleIds: [roleId],
            },
        },
    );
    created.administrators.push(made.createAdministrator.id);
    return login(inject('accessBaseUrl'), 'admin-api', email, PASSWORD);
}

const saveByDirector = async (subjectType: string, tree: object): Promise<string> => {
    const saved = await admin<{ saveApplicabilityScope: { uuid: string } }>(director, SAVE, {
        i: { ownerType: 'rebate-program', ownerUuid: randomUUID(), subjectType, tree },
    });
    expect(saved.errors).toEqual([]);
    return saved.data!.saveApplicabilityScope.uuid;
};

beforeAll(async () => {
    director = await staffToken('director');
    // The default role as bootstrap created it.
    const roles = await call<{ roles: { items: { id: string }[] } }>(
        `query { roles(options: { filter: { code: { eq: "marketer" } } }) { items { id } } }`,
    );
    marketer = await person('scope-marketer@access.test', roles.roles.items[0].id);
    const role = await call<{ createRole: { id: string } }>(
        `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
        {
            i: {
                code: 'terms-reader',
                description: 'Reads terms, no clients',
                permissions: ['ReadCatalog', 'ReadAllCustomerPriceTypes'],
            },
        },
    );
    created.roles.push(role.createRole.id);
    reader = await person('terms-reader@access.test', role.createRole.id);
});

afterAll(async () => {
    for (const id of created.administrators)
        await call(`mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, { id });
    for (const id of created.roles)
        await call(`mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
});

describe('the marketer builds rules without the client base', () => {
    it('gets whole-base counts and no record', async () => {
        for (const subject of ['counterparty', 'partner']) {
            const [whole, own] = await Promise.all(
                [director, marketer].map(token =>
                    admin<Preview>(token, PREVIEW, { s: subject, t: ALL }),
                ),
            );
            expect(own.errors).toEqual([]);
            expect(own.data!.previewScope).toEqual({
                total: whole.data!.previewScope.total,
                limited: false,
                sample: [],
            });
        }
    });

    it('cannot pick, check or read a specific client or partner', async () => {
        const counterparty = seed().counterparties['a-own'];
        const members: Array<[string, string]> = [
            ['counterparty', 'counterparty.member'],
            ['counterparty', 'counterparty.partner'],
            ['partner', 'partner.member'],
        ];
        for (const [subject, slice] of members) {
            const preview = await admin(marketer, PREVIEW, {
                s: subject,
                t: only(slice, counterparty),
            });
            expect(preview.errors.join(), slice).toMatch(/may not use this slice/);
            const save = await admin(marketer, SAVE, {
                i: {
                    ownerType: 'rebate-program',
                    ownerUuid: randomUUID(),
                    subjectType: subject,
                    tree: only(slice, counterparty),
                },
            });
            expect(save.errors.join(), slice).toMatch(/may not use this slice/);
            const uuid = await saveByDirector(subject, only(slice, counterparty));
            const read = await admin(marketer, READ, { u: uuid });
            expect(read.errors.join(), slice).toMatch(/may not use this slice/);
            const labels = await admin<{ scopeValueLabels: unknown[] }>(marketer, LABELS, {
                k: slice,
                ids: [counterparty],
            });
            expect(labels.data!.scopeValueLabels, slice).toEqual([]);
        }
        const check = await admin(marketer, CHECK, {
            s: 'counterparty',
            t: ALL,
            id: counterparty,
        });
        expect(check.errors.join()).toMatch(/counts only/);
        const saved = await admin(marketer, SAVED_CHECK, {
            u: await saveByDirector('counterparty', ALL),
            id: counterparty,
        });
        expect(saved.errors.join()).toMatch(/counts only/);
    });

    it('fills the attribute pickers', async () => {
        for (const key of [
            'counterparty.group',
            'counterparty.manager',
            'counterparty.territory',
            'counterparty.channel',
            'counterparty.priceType',
            'product.brand',
        ]) {
            const result = await admin(marketer, VALUES, { k: key });
            expect(result.errors, key).toEqual([]);
        }
        const hidden = await admin<{ scopeValueOptions: unknown[] }>(marketer, VALUES, {
            k: 'counterparty.member',
        });
        expect(hidden.data!.scopeValueOptions).toEqual([]);
    });

    it.each([
        ['counterparties', `{ counterparties { totalItems } }`],
        ['partners', `{ partners { totalItems } }`],
        ['agreement registry', `{ rebateAgreements { totalItems } }`],
        ['settlement registry', `{ rebateSettlementsRegister { totalItems } }`],
        ['participants', `{ rebateProgramParticipants(programUuid: "${randomUUID()}") { uuid } }`],
        ['partner card', `{ rebatePartnerCard(partnerUuid: "${randomUUID()}") { __typename } }`],
    ])('is refused the %s', async (_name, query) => {
        const result = await admin(marketer, query);
        expect(result.errors.join()).toMatch(DENIED);
    });

    it('reads terms with no names of the clients they were filed for', async () => {
        const counterparty = seed().counterparties['a-own'];
        const day = 24 * 3600 * 1000;
        const justification = `access-names-${randomUUID()}`;
        // A grant request needs an author with an ERP id.
        const filed = await admin(
            await staffToken('manager-a'),
            `mutation($i: DiscountGrantInput!) { requestDiscountGrant(input: $i) { id } }`,
            {
                i: {
                    priceTypeCode: PRICE_TYPES.a,
                    percent: 1,
                    validFrom: new Date().toISOString(),
                    validTo: new Date(Date.now() + 30 * day).toISOString(),
                    justification,
                    counterpartyIds: [counterparty],
                    commitmentLevel: 'own',
                    commitmentExceptionReason: 'access matrix',
                },
            },
        );
        expect(filed.errors).toEqual([]);
        const names = await call<{ counterparty: { legalName: string } }>(
            `query($id: ID!) { counterparty(id: $id) { legalName } }`,
            { id: counterparty },
        );
        const search = { o: { search: names.counterparty.legalName } };
        const byStaff = await admin<Registry>(director, REGISTRY, search);
        expect(byStaff.data!.discountRegistryPage.totalItems).toBeGreaterThan(0);
        const byReader = await admin<Registry>(reader, REGISTRY, search);
        expect(byReader.errors).toEqual([]);
        expect(byReader.data!.discountRegistryPage.totalItems).toBe(0);
        const listed = await admin<Registry>(reader, REGISTRY, { o: { take: 100 } });
        for (const item of listed.data!.discountRegistryPage.items) {
            expect(item).toMatchObject({ partnerIds: null, partnerNames: null });
        }
        const probe = await admin(reader, REGISTRY, {
            o: { filter: { partnerName: { contains: 'a' } } },
        });
        expect(probe.errors.join()).toMatch(DENIED);
    });

    it('cannot file terms that name a client', async () => {
        const day = 24 * 3600 * 1000;
        const result = await admin(
            marketer,
            `mutation($i: DiscountGrantInput!) { requestDiscountGrant(input: $i) { id } }`,
            {
                i: {
                    priceTypeCode: PRICE_TYPES.a,
                    percent: 1,
                    validFrom: new Date().toISOString(),
                    validTo: new Date(Date.now() + 30 * day).toISOString(),
                    justification: 'access-marketer-named',
                    counterpartyIds: [seed().counterparties['a-own']],
                },
            },
        );
        expect(result.errors.length).toBeGreaterThan(0);
        expect(result.data).toBeNull();
    });
});
