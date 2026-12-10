import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { testDbConnection } from '../harness/test-database';
import { PRICE_TYPES, type ActorKey } from '../seed/fixture-plan';

const CREATE = `mutation($i: CreateContractInput!) { createContract(input: $i) { id } }`;
const PREVIEW = `query($i: ContractLimitChangeInput!) { contractLimitChangePreview(input: $i) { valid currency lines { level requestedLimit } } }`;
const REQUEST = `mutation($i: ContractLimitChangeInput!) { requestContractLimitChange(input: $i) { id } }`;
const LIST = `query($c: ID!) { contractLimitChangeRequests(contractId: $c) { id } }`;

const WRITERS: ActorKey[] = ['operator-a', 'manager-a', 'head-a', 'director'];
const OUT_OF_REACH: ActorKey[] = ['manager-b', 'head-b'];

describe('contract limit change scope and right', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'access-test-password';
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let counterparty: string;
    let contractId: string;
    let reader: string;
    let root: string;

    const call = <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
        gqlOk<T>(base(), 'admin-api', query, variables, root);
    const input = (): Record<string, unknown> => ({
        counterpartyId: counterparty,
        justification: 'access test',
        lines: [{ contractId, requestedLimit: '2000', requestedDebtDays: 10 }],
    });

    beforeAll(async () => {
        root = await staffToken('superadmin');
        counterparty = seed().counterparties['a-own'];
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            {
                i: {
                    code: 'limit-reader',
                    description: 'limit-reader',
                    permissions: ['ReadCounterparty'],
                },
            },
        );
        created.roles.push(role.createRole.id);
        await call(
            `mutation($r: String!, $c: String!) { setRoleAccessScopeConfig(roleCode: $r, accessScopeConfig: $c) }`,
            {
                r: 'limit-reader',
                c: JSON.stringify({ counterparty: 'all', order: 'all', proformaInvoice: 'all' }),
            },
        );
        const staff = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Limit',
                    lastName: 'Reader',
                    emailAddress: 'limit-reader@access.test',
                    password,
                    roleIds: [role.createRole.id],
                },
            },
        );
        created.admins.push(staff.createAdministrator.id);
        reader = await login(base(), 'admin-api', 'limit-reader@access.test', password);
        const made = await admin<{ createContract: { id: string } }>(
            await staffToken('director'),
            CREATE,
            {
                i: {
                    counterpartyId: counterparty,
                    name: 'access-limit-contract',
                    organizationId: 'access-org',
                    priceTypeId: PRICE_TYPES.a,
                    currency: 'RUB',
                    contractDate: '2026-01-10',
                    validFrom: '2026-01-10',
                    validTo: '2026-12-31',
                    paymentKind: 'bank',
                    contractType: 'type-access',
                    contractKind: 'kind-access',
                    settlementMode: 'by-orders',
                },
            },
        );
        contractId = made.data!.createContract.id;
        const db = new Client({ ...testDbConnection(), database: inject('accessDatabase') });
        await db.connect();
        try {
            await db.query(
                `UPDATE contract SET "erpId" = $2, "creditLimit" = '1000', "debtDaysLimit" = 7 WHERE id = $1`,
                [contractId, `access-limit-${contractId}`],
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

    it.each(WRITERS)('lets %s preview a change of a visible client contract', async key => {
        const r = await admin<{
            contractLimitChangePreview: { currency: string; lines: unknown[] };
        }>(await staffToken(key), PREVIEW, { i: input() });
        expect(r.errors).toEqual([]);
        expect(r.data!.contractLimitChangePreview.lines).toHaveLength(2);
        const list = await admin(await staffToken(key), LIST, { c: contractId });
        expect(list.errors).toEqual([]);
    });

    it.each(OUT_OF_REACH)(
        'refuses %s a client out of reach, in preview, request and list',
        async key => {
            const token = await staffToken(key);
            expect((await admin(token, PREVIEW, { i: input() })).errors[0]).toMatch(/not found/i);
            expect((await admin(token, REQUEST, { i: input() })).errors[0]).toMatch(/not found/i);
            const list = await admin<{ contractLimitChangeRequests: unknown[] }>(token, LIST, {
                c: contractId,
            });
            expect(list.data?.contractLimitChangeRequests ?? []).toEqual([]);
        },
    );

    it('refuses a role without ManageContracts on every operation', async () => {
        for (const [query, vars] of [
            [PREVIEW, { i: input() }],
            [REQUEST, { i: input() }],
            [LIST, { c: contractId }],
        ] as const) {
            const r = await admin(reader, query, vars);
            expect(r.errors[0]).toMatch(DENIED);
        }
    });
});
