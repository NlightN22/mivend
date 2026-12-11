import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';

const READ = `query { partnerSyncSettings { enabled intervalMinutes group { erpId name } lastRun { at } } }`;
const SET = `mutation($g: String, $m: Int) { setPartnerSyncSettings(groupErpId: $g, intervalMinutes: $m) { enabled intervalMinutes } }`;
const DIRECT_WRITE = `mutation($i: UpdateGlobalSettingsInput!) { updateGlobalSettings(input: $i) { ... on GlobalSettings { id } ... on ErrorResult { message } } }`;
const DIRECT_READ = `query { globalSettings { customFields { partnerSyncGroupErpId } } }`;

describe('partner sync settings need the partner structure right', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'access-test-password';
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let root: string;
    let plain: string;
    let owner: string;

    const call = <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
        gqlOk<T>(base(), 'admin-api', query, variables, root);

    async function staffWith(code: string, permissions: string[]): Promise<string> {
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            { i: { code, description: code, permissions } },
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
        return login(base(), 'admin-api', email, password);
    }

    beforeAll(async () => {
        root = await staffToken('superadmin');
        plain = await staffWith('sync-settings-plain', ['ReadSettings', 'UpdateGlobalSettings']);
        owner = await staffWith('sync-settings-owner', ['ManagePartnerStructure']);
    });

    afterAll(async () => {
        await admin(root, SET, { g: null });
        for (const id of created.admins)
            await call(`mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, { id });
        for (const id of created.roles)
            await call(`mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
    });

    it('lets the partner structure right read and turn the creation off', async () => {
        const off = await admin<{ setPartnerSyncSettings: { enabled: boolean } }>(owner, SET, {
            g: null,
            m: 10,
        });
        expect(off.errors).toEqual([]);
        expect(off.data?.setPartnerSyncSettings.enabled).toBe(false);
        const read = await admin<{ partnerSyncSettings: { intervalMinutes: number } }>(owner, READ);
        expect(read.errors).toEqual([]);
        expect(read.data?.partnerSyncSettings.intervalMinutes).toBe(10);
    });

    it('refuses a settings editor without the right, for read and write', async () => {
        expect((await admin(plain, READ)).errors.join(' ')).toMatch(DENIED);
        const write = await admin(plain, SET, { g: null, m: 20 });
        expect(write.errors.join(' ')).toMatch(DENIED);
        const read = await admin<{ partnerSyncSettings: { intervalMinutes: number } }>(root, READ);
        expect(read.data?.partnerSyncSettings.intervalMinutes).toBe(10);
    });

    it('serves the group picker to the partner structure right and not to a plain editor', async () => {
        const GROUPS = `query { counterpartyGroups(take: 5) { erpId name path } }`;
        expect((await admin(owner, GROUPS)).errors).toEqual([]);
        expect((await admin(plain, GROUPS)).errors.join(' ')).toMatch(DENIED);
    });

    it('answers an unknown group with the refusal, not a silent write', async () => {
        const write = await admin(owner, SET, { g: 'access-no-such-group' });
        expect(write.errors.join(' ')).toMatch(/does not exist or was deleted/);
    });

    it.each([{ partnerSyncGroupErpId: 'start-population' }, { partnerSyncIntervalMinutes: 5 }])(
        'refuses a direct custom field write %j even for the superadmin',
        async fields => {
            const write = await admin(root, DIRECT_WRITE, { i: { customFields: fields } });
            expect(write.errors.join(' ')).toMatch(/not defined|Unknown|cannot be set/i);
        },
    );

    it('does not offer the group field to a direct read', async () => {
        const read = await admin(root, DIRECT_READ);
        expect(read.errors.join(' ')).toMatch(/Cannot query field/i);
    });
});
