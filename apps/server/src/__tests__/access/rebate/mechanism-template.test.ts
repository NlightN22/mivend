import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { admin, DENIED, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';

const INPUT = {
    name: 'Access check template',
    mechanics: ['rebate'],
    documentKinds: ['rebate-agreement'],
    allowedRoles: ['manager'],
    fieldRules: [{ field: 'ratePercent', presence: 'required', max: 5 }],
    controlLevel: 'standard',
    compatibility: 'largest-benefit',
    metrics: ['turnover'],
    intervals: ['quarter'],
    goalKinds: [],
    budgetPolicies: [],
    joiningModes: [],
};
const LIST = `query { mechanismTemplates { uuid key status version metrics } }`;
const CREATE = `mutation($i: MechanismTemplateInput!) { createMechanismTemplate(input: $i) { uuid revision number status } }`;
const WRITES: Array<[string, string]> = [
    ['createMechanismTemplate', CREATE],
    [
        'updateMechanismTemplateDraft',
        `mutation($u: String!, $i: MechanismTemplateInput!) { updateMechanismTemplateDraft(uuid: $u, expectedRevision: 1, input: $i) { uuid } }`,
    ],
    [
        'publishMechanismTemplate',
        `mutation($u: String!) { publishMechanismTemplate(uuid: $u, expectedRevision: 1) { uuid } }`,
    ],
    [
        'createMechanismTemplateVersion',
        `mutation($u: String!) { createMechanismTemplateVersion(uuid: $u) { uuid } }`,
    ],
    [
        'retireMechanismTemplate',
        `mutation($u: String!) { retireMechanismTemplate(uuid: $u) { uuid } }`,
    ],
];

interface Listed {
    mechanismTemplates: Array<{ uuid: string; key: string; status: string }>;
}

// ManageCommercialSettings writes templates; ReadRebate reads published ones only; the scope right opens nothing.
describe('mechanism template API permissions', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'access-test-password';
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let root: string;
    let none: string;
    let reader: string;
    let scoper: string;
    let settings: string;

    const call = <T>(
        token: string,
        query: string,
        variables?: Record<string, unknown>,
    ): Promise<T> => gqlOk<T>(base(), 'admin-api', query, variables, token);

    async function actorWith(code: string, permissions: string[]): Promise<string> {
        const role = await call<{ createRole: { id: string } }>(
            root,
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            { i: { code, description: code, permissions } },
        );
        created.roles.push(role.createRole.id);
        const email = `${code}@access.test`;
        const made = await call<{ createAdministrator: { id: string } }>(
            root,
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Template',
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
        none = await actorWith('template-none', ['ReadCatalog']);
        reader = await actorWith('template-read', ['ReadRebate']);
        scoper = await actorWith('template-scope', ['ManageCommercialScope']);
        settings = await actorWith('template-settings', ['ManageCommercialSettings']);
    });

    afterAll(async () => {
        for (const id of created.admins)
            await call(root, `mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, {
                id,
            });
        for (const id of created.roles)
            await call(root, `mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
    });

    it('refuses the reads without either right', async () => {
        for (const query of [
            LIST,
            `query { mechanismTemplateOptions { mechanics } }`,
            `query { mechanismTemplate(uuid: "x") { uuid } }`,
        ]) {
            expect((await admin(none, query)).errors.join()).toMatch(DENIED);
        }
    });

    it.each(WRITES)('refuses %s without the settings right', async (_name, query) => {
        for (const token of [none, reader, scoper]) {
            const result = await admin(token, query, { u: 'x', i: INPUT });
            expect(result.errors.join()).toMatch(DENIED);
        }
    });

    it('seeds the catalog and takes a template from draft to retired, hiding drafts from a reader', async () => {
        const seeded = await call<Listed>(settings, LIST);
        expect(seeded.mechanismTemplates.map(t => t.key)).toContain('rebate-turnover');

        const { createMechanismTemplate: made } = await call<{
            createMechanismTemplate: { uuid: string; number: string; status: string };
        }>(settings, CREATE, { i: INPUT });
        expect(made).toMatchObject({ status: 'draft' });
        expect(made.number).toMatch(/^\d{10}$/);
        const uuids = async (token: string): Promise<string[]> =>
            (await call<Listed>(token, LIST)).mechanismTemplates.map(t => t.uuid);
        expect(await uuids(reader)).not.toContain(made.uuid);

        const offered = async (): Promise<string[]> =>
            (
                await call<{ rebateTemplates: Array<{ uuid: string; current: boolean }> }>(
                    reader,
                    `query { rebateTemplates { uuid current } }`,
                )
            ).rebateTemplates
                .filter(t => t.current)
                .map(t => t.uuid);
        await call(
            settings,
            `mutation($u: String!) { publishMechanismTemplate(uuid: $u, expectedRevision: 1) { uuid } }`,
            { u: made.uuid },
        );
        expect(await uuids(reader)).toContain(made.uuid);
        expect(await offered()).toContain(made.uuid);
        const late = await admin(
            settings,
            `mutation($u: String!, $i: MechanismTemplateInput!) { updateMechanismTemplateDraft(uuid: $u, expectedRevision: 1, input: $i) { uuid } }`,
            { u: made.uuid, i: INPUT },
        );
        expect(late.errors.join()).toContain('mechanismTemplate.NOT_DRAFT');

        await call(
            settings,
            `mutation($u: String!) { retireMechanismTemplate(uuid: $u) { uuid } }`,
            { u: made.uuid },
        );
        expect(await offered()).not.toContain(made.uuid);
    });
});
