import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { testDbConnection } from '../harness/test-database';
import { PRICE_TYPES, type ActorKey } from '../seed/fixture-plan';

const CREATE = `mutation($i: CreateContractInput!) { createContract(input: $i) { id uuid number version awaitingErp status erpId } }`;
const UPDATE = `mutation($i: UpdateContractInput!) { updateContract(input: $i) { id version name } }`;
const LIST = `query($c: ID!) { contracts(counterpartyId: $c) { id name awaitingErp } }`;
const CARD = `query($id: ID!) { contract(id: $id) { id name } }`;

interface Created {
    id: string;
    uuid: string;
    number: string;
    version: number;
    awaitingErp: boolean;
    erpId: string | null;
}

const refs = { organizationId: 'access-org', currency: 'RUB' };
const DEFAULT_TYPE = `query($c: ID!) { contractDefaultPriceType(counterpartyId: $c) }`;

const input = (counterpartyId: string, name: string): Record<string, unknown> => ({
    counterpartyId,
    name,
    ...refs,
    contractDate: '2026-01-10',
    validFrom: '2026-01-10',
    validTo: '2026-12-31',
    paymentKind: 'bank',
    contractType: 'type-access',
    contractKind: 'kind-access',
    settlementMode: 'by-orders',
});

const WRITERS: ActorKey[] = ['operator-a', 'manager-a', 'head-a', 'director'];
const OUT_OF_REACH: ActorKey[] = ['manager-b', 'head-b'];

describe('contract create and edit', () => {
    let counterparty: string;

    beforeAll(() => {
        counterparty = seed().counterparties['a-own'];
    });

    it.each(WRITERS)('lets %s create and edit a contract of a visible client', async key => {
        const token = await staffToken(key);
        const created = await admin<{ createContract: Created }>(token, CREATE, {
            i: input(counterparty, `access-contract-${key}`),
        });
        expect(created.errors).toEqual([]);
        const contract = created.data!.createContract;
        expect(contract).toMatchObject({ version: 1, awaitingErp: true, erpId: null });
        expect(contract.number).toMatch(/^\d+$/);
        const updated = await admin<{ updateContract: { version: number } }>(token, UPDATE, {
            i: { id: contract.id, name: `access-contract-${key}-edited`, reason: 'access test' },
        });
        expect(updated.errors).toEqual([]);
        expect(updated.data!.updateContract.version).toBe(2);
        const list = await admin<{ contracts: { id: string }[] }>(token, LIST, { c: counterparty });
        expect(list.data!.contracts.map(c => c.id)).toContain(contract.id);
    });

    it.each(OUT_OF_REACH)(
        'refuses %s a client out of reach, in the list, card and create',
        async key => {
            const token = await staffToken(key);
            const created = await admin(token, CREATE, {
                i: input(counterparty, 'access-contract-hidden'),
            });
            expect(created.errors[0]).toMatch(/not found/i);
            const list = await admin(token, LIST, { c: counterparty });
            expect(list.errors[0]).toMatch(/not found/i);
            const owner = await admin<{ createContract: Created }>(
                await staffToken('director'),
                CREATE,
                { i: input(counterparty, `access-contract-for-${key}`) },
            );
            const id = owner.data!.createContract.id;
            expect(
                (await admin<{ contract: unknown }>(token, CARD, { id })).data?.contract,
            ).toBeNull();
            const edit = await admin(token, UPDATE, {
                i: { id, name: 'stolen', reason: 'access test' },
            });
            expect(edit.errors[0]).toMatch(/not found/i);
        },
    );
});

describe('contract price type and credit fields', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'access-test-password';
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let contractId: string;
    let reader: string;
    let creditReader: string;
    let root: string;

    const call = <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
        gqlOk<T>(base(), 'admin-api', query, variables, root);

    async function staffWith(code: string, permissions: string[]): Promise<string> {
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            { i: { code, description: code, permissions } },
        );
        created.roles.push(role.createRole.id);
        await call(
            `mutation($r: String!, $c: String!) { setRoleAccessScopeConfig(roleCode: $r, accessScopeConfig: $c) }`,
            {
                r: code,
                c: JSON.stringify({ counterparty: 'all', order: 'all', proformaInvoice: 'all' }),
            },
        );
        const email = `${code}@access.test`;
        const admin_ = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Contract',
                    lastName: code,
                    emailAddress: email,
                    password,
                    roleIds: [role.createRole.id],
                },
            },
        );
        created.admins.push(admin_.createAdministrator.id);
        return login(base(), 'admin-api', email, password);
    }

    beforeAll(async () => {
        root = await staffToken('superadmin');
        reader = await staffWith('contract-reader', ['ReadCounterparty']);
        creditReader = await staffWith('contract-credit-reader', [
            'ReadCounterparty',
            'ReadCounterpartyCredit',
        ]);
        const made = await admin<{ createContract: { id: string } }>(
            await staffToken('director'),
            CREATE,
            { i: input(seed().counterparties['a-own'], 'access-contract-credit') },
        );
        contractId = made.data!.createContract.id;
        const db = new Client({ ...testDbConnection(), database: inject('accessDatabase') });
        await db.connect();
        try {
            await db.query(
                `UPDATE contract SET "creditLimit" = '1000', "effectiveCreditLimit" = 900, "debtDaysLimit" = 7, "controlledIndividually" = true WHERE id = $1`,
                [contractId],
            );
        } finally {
            await db.end();
        }
    });

    afterAll(async () => {
        for (const id of created.admins)
            await call(`mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, { id });
        for (const id of created.roles)
            await call(`mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
    });

    const CREDIT = `query($id: ID!) { contract(id: $id) { creditLimit effectiveCreditLimit debtDaysLimit controlledIndividually } }`;

    it('returns the credit fields as null without ReadCounterpartyCredit and the values with it', async () => {
        const without = await admin<{ contract: Record<string, unknown> }>(reader, CREDIT, {
            id: contractId,
        });
        expect(without.errors).toEqual([]);
        expect(without.data!.contract).toEqual({
            creditLimit: null,
            effectiveCreditLimit: null,
            debtDaysLimit: null,
            controlledIndividually: null,
        });
        const withRight = await admin<{ contract: Record<string, unknown> }>(creditReader, CREDIT, {
            id: contractId,
        });
        expect(withRight.data!.contract).toMatchObject({
            creditLimit: '1000',
            debtDaysLimit: 7,
            controlledIndividually: true,
        });
    });

    it('serves the non-credit types and the type filter only to who may read contracts', async () => {
        const types = `query { nonCreditContractTypes }`;
        expect((await admin(reader, types)).errors).toEqual([]);
        const outsider = await staffWith('contract-outsider', ['ReadCatalog']);
        expect((await admin(outsider, types)).errors[0]).toMatch(DENIED);
        const filtered = await admin(
            await staffToken('director'),
            `query { contractsExpiring(withinDays: 3650, options: { filter: { contractType: { eq: "none" } } }) { totalItems } }`,
        );
        expect(filtered).toMatchObject({
            errors: [],
            data: { contractsExpiring: { totalItems: 0 } },
        });
    });

    it('refuses a role without ManageContracts to create or update', async () => {
        const create = await admin(reader, CREATE, {
            i: input(seed().counterparties['a-own'], 'access-contract-reader'),
        });
        expect(create.errors[0]).toMatch(DENIED);
        const update = await admin(reader, UPDATE, {
            i: { id: contractId, name: 'nope', reason: 'access test' },
        });
        expect(update.errors[0]).toMatch(DENIED);
        const renew = await admin(
            reader,
            `mutation($id: ID!) { renewContract(id: $id, termMonths: 3) { id } }`,
            {
                id: contractId,
            },
        );
        expect(renew.errors[0]).toMatch(DENIED);
        const worklist = await admin(reader, `query { contractsExpiring { totalItems } }`);
        expect(worklist.errors[0]).toMatch(DENIED);
    });

    it('keeps the contract price type out of the actor hands', async () => {
        const token = await staffToken('manager-a');
        const counterparty = seed().counterparties['a-own'];
        const def = await admin<{ contractDefaultPriceType: string }>(token, DEFAULT_TYPE, {
            c: counterparty,
        });
        const stored = def.data!.contractDefaultPriceType;
        const other = Object.values(PRICE_TYPES).find(code => code !== stored)!;
        const refused = await admin(token, CREATE, {
            i: { ...input(counterparty, 'access-contract-pt-other'), priceTypeId: other },
        });
        expect(refused.errors[0]).toMatch(/CONTRACT_PRICE_TYPE_NOT_EDITABLE/);
        const mine = await admin<{ createContract: { id: string } }>(token, CREATE, {
            i: input(counterparty, 'access-contract-pt-change'),
        });
        expect(mine.errors).toEqual([]);
        const id = mine.data!.createContract.id;
        const change = await admin(token, UPDATE, {
            i: { id, priceTypeId: other, reason: 'access test' },
        });
        expect(change.errors[0]).toMatch(/CONTRACT_PRICE_TYPE_NOT_EDITABLE/);
        const same = await admin(token, UPDATE, {
            i: { id, priceTypeId: stored, reason: 'access test' },
        });
        expect(same.errors).toEqual([]);
    });
});
