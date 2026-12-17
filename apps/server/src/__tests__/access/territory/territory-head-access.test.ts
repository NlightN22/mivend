import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { DEPARTMENTS } from '../seed/fixture-plan';

const CREATE = `mutation($i: CreateTerritoryInput!) { createTerritory(input: $i) { id headAdministratorId } }`;
const SET_HEAD = `mutation($t: ID!, $a: ID!) { setTerritoryHead(territoryId: $t, administratorId: $a) { id headAdministratorId } }`;
const NOT_ALLOWED = /right to assign territory heads/;

// The right to assign heads decides who may name or change a territory head; everybody else leads what they create.
describe('territory head right', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'territory-head-pass-1';
    const suffix = Math.random().toString(36).slice(2, 10);
    const created: { admins: string[]; roles: string[]; territories: string[] } = {
        admins: [],
        roles: [],
        territories: [],
    };
    let root: string;
    let channelId: string;
    let withoutRight: { token: string; id: string };
    let substitute: { token: string; id: string };

    const call = <T>(query: string, variables: Record<string, unknown>): Promise<T> =>
        gqlOk<T>(base(), 'admin-api', query, variables, root);

    async function actor(
        label: string,
        permissions: string[],
    ): Promise<{ token: string; id: string }> {
        const code = `probe-territory-head-${label}-${suffix}`;
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            { i: { code, description: code, permissions } },
        );
        created.roles.push(role.createRole.id);
        await call(
            `mutation($r: String!, $c: String!) { setRoleAccessScopeConfig(roleCode: $r, accessScopeConfig: $c) }`,
            { r: code, c: JSON.stringify({ territory: 'all' }) },
        );
        const email = `${code}@access.test`;
        const account = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Head',
                    lastName: label,
                    emailAddress: email,
                    password,
                    roleIds: [role.createRole.id],
                },
            },
        );
        created.admins.push(account.createAdministrator.id);
        return {
            token: await login(base(), 'admin-api', email, password),
            id: account.createAdministrator.id,
        };
    }

    const input = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
        i: {
            name: `probe head ${suffix} ${Math.random().toString(36).slice(2, 6)}`,
            departmentErpId: DEPARTMENTS.root,
            channelId,
            assigneeAdministratorId: seed().admins['manager-a'],
            ...over,
        },
    });
    const makeTerritory = async (
        token: string,
        over: Record<string, unknown> = {},
    ): Promise<string> => {
        const made = await admin<{ createTerritory: { id: string } }>(token, CREATE, input(over));
        const id = made.data!.createTerritory.id;
        created.territories.push(id);
        return id;
    };

    beforeAll(async () => {
        root = await staffToken('superadmin');
        const channel = await call<{ createSalesChannel: { id: string } }>(
            `mutation($n: String!) { createSalesChannel(name: $n) { id } }`,
            { n: `probe head channel ${suffix}` },
        );
        channelId = channel.createSalesChannel.id;
        const editor = ['ReadTerritories', 'EditTerritories', 'BeTerritoryAssignee'];
        withoutRight = await actor('plain', editor);
        substitute = await actor('substitute', [...editor, 'AssignTerritoryHead']);
    });

    afterAll(async () => {
        for (const id of created.territories)
            await admin(root, `mutation($t: ID!) { deleteTerritory(territoryId: $t) }`, { t: id });
        for (const id of created.admins)
            await admin(root, `mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, {
                id,
            });
        for (const id of created.roles)
            await admin(root, `mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
    });

    it('a caller without the right leads what they create and cannot name another head', async () => {
        const refused = await admin(
            withoutRight.token,
            CREATE,
            input({ headAdministratorId: seed().admins['manager-b'] }),
        );
        expect(refused.errors.join()).toMatch(NOT_ALLOWED);
        const id = await makeTerritory(withoutRight.token);
        const read = await admin<{ territory: { headAdministratorId: string } }>(
            withoutRight.token,
            `query($t: ID!) { territory(id: $t) { headAdministratorId } }`,
            { t: id },
        );
        expect(read.data!.territory.headAdministratorId).toBe(withoutRight.id);
    });

    it('keeping the head passes, changing it is refused without the right', async () => {
        const id = await makeTerritory(withoutRight.token);
        const kept = await admin(withoutRight.token, SET_HEAD, { t: id, a: withoutRight.id });
        expect(kept.errors).toEqual([]);
        const changed = await admin(withoutRight.token, SET_HEAD, {
            t: id,
            a: seed().admins['manager-b'],
        });
        expect(changed.errors.join()).toMatch(NOT_ALLOWED);
    });

    it('a holder of the right, a substitute holder of any role, the general director and the superadmin may change it', async () => {
        const target = seed().admins['manager-b'];
        const id = await makeTerritory(withoutRight.token);
        for (const token of [substitute.token, await staffToken('director'), root]) {
            const done = await admin<{ setTerritoryHead: { headAdministratorId: string } }>(
                token,
                SET_HEAD,
                { t: id, a: target },
            );
            expect(done.errors).toEqual([]);
            expect(done.data!.setTerritoryHead.headAdministratorId).toBe(target);
            await admin(token, SET_HEAD, { t: id, a: withoutRight.id });
        }
    });

    it('a department head without the right is refused another head, and a create without a responsible person', async () => {
        const head = await staffToken('head-a');
        const refused = await admin(
            head,
            CREATE,
            input({ headAdministratorId: seed().admins['manager-b'] }),
        );
        expect(refused.errors.join()).toMatch(NOT_ALLOWED);
        const noResponsible = await admin(root, CREATE, input({ assigneeAdministratorId: null }));
        expect(noResponsible.errors.join()).toMatch(/needs a responsible person/);
    });
});
