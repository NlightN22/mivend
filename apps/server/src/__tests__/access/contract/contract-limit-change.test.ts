import { Client } from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { testDbConnection } from '../harness/test-database';
import { PRICE_TYPES, type ActorKey } from '../seed/fixture-plan';

const CREATE = `mutation($i: CreateContractInput!) { createContract(input: $i) { id } }`;
const PREVIEW = `query($i: ContractLimitChangeInput!) { contractLimitChangePreview(input: $i) { valid currency lines { level requestedLimit } } }`;
const REQUEST = `mutation($i: ContractLimitChangeInput!) { requestContractLimitChange(input: $i) { id } }`;
const CONTEXT = `query($c: ID!) { contractLimitChangeContext(contractId: $c) { currency currentDebt overdueAmount turnover12m averageCheck currentLimit limitUsedPercent } }`;
const STALE = `query($c: ID!) { contractLimitChangeRequests(contractId: $c) { number statusReason statusReasonCode statusReasonFacts { figure capLevel exceededBy } } }`;
const LIST = `query($c: ID!) { contractLimitChangeRequests(contractId: $c) { id number status justification lines { level currentLimit requestedLimit currentDebtDays requestedDebtDays } } }`;

const WRITERS: ActorKey[] = ['operator-a', 'manager-a', 'head-a', 'director'];
const OUT_OF_REACH: ActorKey[] = ['manager-b', 'head-b'];

describe('contract limit change scope and right', () => {
    const base = (): string => inject('accessBaseUrl');
    const password = 'access-test-password';
    const created: { admins: string[]; roles: string[] } = { admins: [], roles: [] };
    let counterparty: string;
    let contractId: string;
    let reader: string;
    let noCredit: string;
    let root: string;

    const call = <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
        gqlOk<T>(base(), 'admin-api', query, variables, root);
    const input = (): Record<string, unknown> => ({
        counterpartyId: counterparty,
        justification: 'Access test: the client orders more each month and pays on time',
        lines: [{ contractId, requestedLimit: '2000', requestedDebtDays: 10 }],
    });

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
        const staff = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Limit',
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
        counterparty = seed().counterparties['a-own'];
        reader = await staffWith('limit-reader', ['ReadCounterparty']);
        noCredit = await staffWith('limit-no-credit', ['ReadCounterparty', 'ManageContracts']);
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
                `INSERT INTO contract_limit_change_request (uuid, number, version, status, "counterpartyId", payload, "initiatorErpId")
                 VALUES (gen_random_uuid(), '9000001', 1, 'submitted', $1, $2, 'staff-1')`,
                [
                    counterparty,
                    JSON.stringify({
                        currency: 'RUB',
                        justification: 'seeded',
                        counterpartyName: 'c',
                        lines: [
                            {
                                level: 'contract',
                                subjectId: 'x',
                                contractId: Number(contractId),
                                name: 'n',
                                currentLimit: 1000,
                                requestedLimit: 2000,
                                currentDebtDays: 7,
                                requestedDebtDays: 10,
                            },
                        ],
                    }),
                ],
            );
            await db.query(
                `INSERT INTO contract_limit_change_target ("requestId", "contractId", open) SELECT id, $1::int, true FROM contract_limit_change_request`,
                [contractId],
            );
            await db.query(
                `INSERT INTO contract_limit_change_request (uuid, number, version, status, "counterpartyId", "statusReason", payload, "initiatorErpId")
                 VALUES (gen_random_uuid(), '9000002', 1, 'stale', $1, 'The limits would exceed the partner amount by 300', $2, 'staff-1')`,
                [
                    counterparty,
                    JSON.stringify({
                        currency: 'RUB',
                        justification: 'seeded',
                        counterpartyName: 'c',
                        lines: [],
                        stale: {
                            code: 'CAP_EXCEEDED',
                            facts: [{ figure: 'amount', capLevel: 'partner', exceededBy: 300 }],
                        },
                    }),
                ],
            );
            await db.query(
                `INSERT INTO contract_limit_change_target ("requestId", "contractId", open) SELECT id, $1::int, false FROM contract_limit_change_request WHERE number = '9000002'`,
                [contractId],
            );
            await db.query(
                `UPDATE contract SET "erpId" = $2, "creditLimit" = '1000', "debtDaysLimit" = 7 WHERE id = $1`,
                [contractId, `access-limit-${contractId}`],
            );
        } finally {
            await db.end();
        }
    });

    afterAll(async () => {
        const db = new Client({ ...testDbConnection(), database: inject('accessDatabase') });
        await db.connect();
        try {
            await db.query('DELETE FROM contract_limit_change_target');
            await db.query('DELETE FROM contract_limit_change_request');
            await db.query(`UPDATE contract SET "erpId" = NULL WHERE id = $1`, [contractId]);
        } finally {
            await db.end();
        }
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

    it.each(WRITERS)('shows %s the client picture of a visible client contract', async key => {
        const r = await admin<{
            contractLimitChangeContext: { currency: string; currentLimit: number | null };
        }>(await staffToken(key), CONTEXT, { c: contractId });
        expect(r.errors).toEqual([]);
        expect(r.data!.contractLimitChangeContext).toMatchObject({
            currency: 'RUB',
            currentLimit: 1000,
        });
    });

    it.each(OUT_OF_REACH)('answers %s not found for the client picture out of reach', async key => {
        const r = await admin(await staffToken(key), CONTEXT, { c: contractId });
        expect(r.errors[0]).toMatch(/not found/i);
    });

    it('refuses the client picture without ManageContracts or without ReadCounterpartyCredit', async () => {
        expect((await admin(reader, CONTEXT, { c: contractId })).errors[0]).toMatch(DENIED);
        expect((await admin(noCredit, CONTEXT, { c: contractId })).errors[0]).toMatch(DENIED);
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

    it('keeps the figures of a stale cap request out of the code facts and the text without ReadCounterpartyCredit', async () => {
        type Stale = {
            number: string;
            statusReason: string | null;
            statusReasonCode: string | null;
            statusReasonFacts: Array<{ exceededBy: number | null }> | null;
        };
        const masked = await admin<{ contractLimitChangeRequests: Stale[] }>(noCredit, STALE, {
            c: contractId,
        });
        expect(masked.errors).toEqual([]);
        const row = masked.data!.contractLimitChangeRequests.find(r => r.number === '9000002')!;
        expect(row.statusReasonCode).toBe('CAP_EXCEEDED');
        expect(row.statusReasonFacts).toEqual([
            { figure: 'amount', capLevel: 'partner', exceededBy: null },
        ]);
        expect(row.statusReason).toBeNull();
        const full = await admin<{ contractLimitChangeRequests: Stale[] }>(
            await staffToken('manager-a'),
            STALE,
            { c: contractId },
        );
        const open = full.data!.contractLimitChangeRequests.find(r => r.number === '9000002')!;
        expect(open.statusReasonFacts?.[0].exceededBy).toBe(300);
        expect(open.statusReason).toContain('300');
    });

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

    it('masks the amounts and days of the list and refuses preview and request without ReadCounterpartyCredit', async () => {
        const masked = await admin<{
            contractLimitChangeRequests: Array<{
                number: string;
                justification: string;
                lines: Array<Record<string, unknown>>;
            }>;
        }>(noCredit, LIST, { c: contractId });
        expect(masked.errors).toEqual([]);
        const row = masked.data!.contractLimitChangeRequests.find(r => r.number === '9000001')!;
        expect(row).toMatchObject({ number: '9000001', justification: 'seeded' });
        expect(row.lines[0]).toEqual({
            level: 'contract',
            currentLimit: null,
            requestedLimit: null,
            currentDebtDays: null,
            requestedDebtDays: null,
        });
        const full = await admin<{
            contractLimitChangeRequests: Array<{
                number: string;
                lines: Array<Record<string, unknown>>;
            }>;
        }>(await staffToken('manager-a'), LIST, { c: contractId });
        expect(
            full.data!.contractLimitChangeRequests.find(r => r.number === '9000001')!.lines[0],
        ).toMatchObject({
            currentLimit: 1000,
            requestedLimit: 2000,
            currentDebtDays: 7,
            requestedDebtDays: 10,
        });
        for (const [query, vars] of [
            [PREVIEW, { i: input() }],
            [REQUEST, { i: input() }],
        ] as const) {
            expect((await admin(noCredit, query, vars)).errors[0]).toMatch(DENIED);
        }
    });
});
