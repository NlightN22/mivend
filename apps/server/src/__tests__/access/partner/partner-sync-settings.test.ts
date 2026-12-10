import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { admin, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';

const READ = `query { globalSettings { customFields { partnerSyncGroupErpId partnerSyncIntervalMinutes } } }`;
const WRITE = `mutation($i: UpdateGlobalSettingsInput!) { updateGlobalSettings(input: $i) { ... on GlobalSettings { id } ... on ErrorResult { message } } }`;
const SECRET = 'access-sync-group';
// A field-level requiresPermission refusal words itself differently from the operation-level one.
const REFUSED = /not currently authorized|do not have the required permissions/i;

describe('partner sync settings need the partner structure right', () => {
    const base = (): string => inject('accessBaseUrl');
    const code = 'sync-settings-only';
    const password = 'access-test-password';
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let root: string;
    let plain: string;

    const call = <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
        gqlOk<T>(base(), 'admin-api', query, variables, root);
    const group = async (): Promise<string | null> => {
        const read = await admin<{
            globalSettings: { customFields: { partnerSyncGroupErpId: string | null } };
        }>(root, READ);
        expect(read.errors).toEqual([]);
        return read.data!.globalSettings.customFields.partnerSyncGroupErpId;
    };

    beforeAll(async () => {
        root = await staffToken('superadmin');
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            {
                i: {
                    code,
                    description: code,
                    permissions: ['ReadSettings', 'UpdateGlobalSettings'],
                },
            },
        );
        created.roles.push(role.createRole.id);
        const email = `${code}@access.test`;
        const staff = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Sync',
                    lastName: code,
                    emailAddress: email,
                    password,
                    roleIds: [role.createRole.id],
                },
            },
        );
        created.admins.push(staff.createAdministrator.id);
        plain = await login(base(), 'admin-api', email, password);
    });

    afterAll(async () => {
        await admin(root, WRITE, { i: { customFields: { partnerSyncGroupErpId: null } } });
        for (const id of created.admins)
            await call(`mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, { id });
        for (const id of created.roles)
            await call(`mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
    });

    it('lets the superadmin set and read the group', async () => {
        const write = await admin(root, WRITE, {
            i: { customFields: { partnerSyncGroupErpId: SECRET } },
        });
        expect(write.errors).toEqual([]);
        expect(await group()).toBe(SECRET);
    });

    it('hides both fields from a settings editor without the right', async () => {
        const read = await admin<{ globalSettings: { customFields: Record<string, unknown> } }>(
            plain,
            READ,
        );
        const fields = read.data?.globalSettings?.customFields;
        expect(read.errors.length > 0 || fields?.partnerSyncGroupErpId == null).toBe(true);
        expect(JSON.stringify(read.data)).not.toContain(SECRET);
    });

    it.each([{ partnerSyncGroupErpId: 'start-population' }, { partnerSyncIntervalMinutes: 5 }])(
        'refuses a settings editor without the right writing %j',
        async fields => {
            const write = await admin(plain, WRITE, { i: { customFields: fields } });
            expect(write.errors.join(' ')).toMatch(REFUSED);
            expect(await group()).toBe(SECRET);
        },
    );
});
