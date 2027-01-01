import { afterAll, beforeAll, describe, expect, it, inject } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { PRICE_TYPES, type ActorKey } from '../seed/fixture-plan';

const CREATE = `mutation($i: CreateContractInput!) { createContract(input: $i) { id number } }`;
const DEFECTS = `query { contractDefects(options: { take: 50, filter: { rule: { in: ["expired-still-live"] } } }) { totalItems items { contractId ruleCodes } } }`;
const RULES = `query { contractDefectRules { code labelKey } }`;

const day = (offset: number): string => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return d.toISOString().slice(0, 10);
};

type Defects = { contractDefects: { totalItems: number; items: Array<{ contractId: string }> } };

describe('contract defects access', () => {
    const base = (): string => inject('accessBaseUrl');
    const suffix = Math.random().toString(36).slice(2, 10);
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let root: string;
    let own: string;
    let other: string;

    async function make(counterpartyId: string, name: string): Promise<string> {
        const made = await admin<{ createContract: { id: string } }>(
            await staffToken('director'),
            CREATE,
            {
                i: {
                    counterpartyId,
                    name,
                    organizationId: 'access-org',
                    priceTypeId: PRICE_TYPES.a,
                    currency: 'RUB',
                    contractDate: day(-100),
                    validFrom: day(-100),
                    validTo: day(-10),
                    paymentKind: 'bank',
                    contractType: 'type-access',
                    contractKind: 'kind-access',
                    settlementMode: 'by-orders',
                },
            },
        );
        expect(made.errors).toEqual([]);
        return made.data!.createContract.id;
    }

    async function probe(permissions: string[]): Promise<string> {
        const code = `probe-contract-defects-${suffix}`;
        const call = <T>(query: string, variables: Record<string, unknown>): Promise<T> =>
            gqlOk<T>(base(), 'admin-api', query, variables, root);
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            { i: { code, description: code, permissions } },
        );
        created.roles.push(role.createRole.id);
        const email = `${code}@access.test`;
        const account = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Defects',
                    lastName: 'Probe',
                    emailAddress: email,
                    password: 'contract-defects-pass-1',
                    roleIds: [role.createRole.id],
                },
            },
        );
        created.admins.push(account.createAdministrator.id);
        return login(base(), 'admin-api', email, 'contract-defects-pass-1');
    }

    beforeAll(async () => {
        root = await staffToken('superadmin');
        own = await make(seed().counterparties['a-own'], 'defect-own');
        other = await make(seed().counterparties['b-own'], 'defect-other');
    });

    afterAll(async () => {
        for (const id of created.admins)
            await admin(root, `mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, {
                id,
            });
        for (const id of created.roles)
            await admin(root, `mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
    });

    it('refuses both queries without ReadCounterparty', async () => {
        const token = await probe(['ReadPartners']);
        expect((await admin(token, DEFECTS)).errors.join()).toMatch(DENIED);
        expect((await admin(token, RULES)).errors.join()).toMatch(DENIED);
    });

    it('serves the registry to every staff role that reads counterparties', async () => {
        for (const key of ['manager-a', 'head-a', 'operator-a', 'director'] as ActorKey[]) {
            const rules = await admin<{ contractDefectRules: Array<{ code: string }> }>(
                await staffToken(key),
                RULES,
            );
            expect(rules.errors).toEqual([]);
            expect(rules.data!.contractDefectRules).toHaveLength(8);
        }
    });

    it.each([
        ['manager-a', true, false],
        ['head-a', true, false],
        ['manager-b', false, true],
        ['head-b', false, true],
        ['director', true, true],
    ] as Array<[ActorKey, boolean, boolean]>)(
        'gives %s the defects of visible clients only, total included',
        async (key, seesOwn, seesOther) => {
            const res = await admin<Defects>(await staffToken(key), DEFECTS);
            expect(res.errors).toEqual([]);
            const ids = res.data!.contractDefects.items.map(i => i.contractId);
            expect(ids.includes(own)).toBe(seesOwn);
            expect(ids.includes(other)).toBe(seesOther);
            expect(res.data!.contractDefects.totalItems).toBe(ids.length);
        },
    );
});
