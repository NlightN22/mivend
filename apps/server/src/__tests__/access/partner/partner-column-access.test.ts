import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { counterpartyErpId, type ActorKey } from '../seed/fixture-plan';
import { freeFromSeedPartner, restoreToSeedPartner } from './free-seed-counterparty';

const CREATE = `mutation($i: PartnerCreateInput!) { createPartner(input: $i) { id } }`;
const COLUMN = `query($e: [String!]!, $f: CounterpartyFilterParameter) {
    counterparties(options: { erpIds: $e, filter: $f }) { items { erpId currentPartner { id name } } }
}`;

const names = { own: 'Access column own', foreign: 'Access column foreign' };
const ids = { own: '', foreign: '' };
const MASKED = { id: null, name: null };

describe('current partner column of the counterparties list', () => {
    type Ref = { id: string | null; name: string | null } | null;
    const base = (): string => inject('accessBaseUrl');
    const password = 'partner-column-pass-1';
    const suffix = Math.random().toString(36).slice(2, 10);
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let root: string;

    async function probe(label: string, permissions: string[]): Promise<string> {
        const code = `probe-partner-column-${label}-${suffix}`;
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
                    firstName: 'Column',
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
        const director = await staffToken('director');
        await freeFromSeedPartner(director, ['a-own', 'b-team']);
        const make = async (
            key: 'own' | 'foreign',
            cp: 'a-own' | 'b-team',
            owner: ActorKey,
        ): Promise<void> => {
            const result = await admin<{ createPartner: { id: string } }>(director, CREATE, {
                i: {
                    counterpartyId: seed().counterparties[cp],
                    name: names[key],
                    responsibleAdministratorId: seed().admins[owner],
                },
            });
            expect(result.errors).toEqual([]);
            ids[key] = result.data!.createPartner.id;
        };
        await make('own', 'a-own', 'manager-a');
        await make('foreign', 'b-team', 'manager-b');
    });

    afterAll(async () => {
        for (const id of created.admins)
            await admin(root, `mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, {
                id,
            });
        for (const id of created.roles)
            await admin(root, `mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
        await restoreToSeedPartner(
            await staffToken('director'),
            [ids.own, ids.foreign].filter(Boolean),
        );
    });

    const rows = async (token: string, f?: object): Promise<Record<string, Ref>> => {
        const result = await admin<{
            counterparties: { items: { erpId: string; currentPartner: Ref }[] };
        }>(token, COLUMN, { e: (['a-own', 'b-team'] as const).map(counterpartyErpId), f });
        expect(result.errors).toEqual([]);
        return Object.fromEntries(
            result.data!.counterparties.items.map(r => [r.erpId, r.currentPartner]),
        );
    };
    const own = counterpartyErpId('a-own');
    const foreign = counterpartyErpId('b-team');

    it('names the partner inside the caller partner scope and masks one outside it, keeping that it exists', async () => {
        const manager = await rows(await staffToken('manager-a'));
        expect(manager[own]).toEqual({ id: ids.own, name: names.own });
        expect(manager[foreign]).toEqual(MASKED);
        expect(JSON.stringify(manager)).not.toContain(ids.foreign);
        const director = await rows(await staffToken('director'));
        expect(director[foreign]).toEqual({ id: ids.foreign, name: names.foreign });
    });

    it('masks every partner for a ReadCounterparty holder without ReadPartners, even with the whole partner scope', async () => {
        const without = await rows(await probe('no-read', ['ReadCounterparty']));
        expect(without[own]).toEqual(MASKED);
        expect(without[foreign]).toEqual(MASKED);
        const withRight = await rows(await probe('read', ['ReadCounterparty', 'ReadPartners']));
        expect(withRight[own]).toEqual({ id: ids.own, name: names.own });
        expect(withRight[foreign]).toEqual({ id: ids.foreign, name: names.foreign });
    });

    it('finds a masked partner by hasPartner without revealing it', async () => {
        const token = await staffToken('manager-a');
        const found = await rows(token, { hasPartner: { eq: true } });
        expect(Object.keys(found).sort()).toEqual([own, foreign].sort());
        expect(await rows(token, { hasPartner: { eq: false } })).toEqual({});
    });
});
