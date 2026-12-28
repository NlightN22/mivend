import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { gqlOk, login } from '../harness/graphql';
import { PRICE_TYPES } from '../seed/fixture-plan';

const CREATE = `mutation($i: CreateContractInput!) { createContract(input: $i) { id } }`;
const ADD = `mutation($i: CreateContractCommitmentInput!) { createContractCommitment(input: $i) { id } }`;
const ADD_WITH_FULFILMENT = `mutation($i: CreateContractCommitmentInput!) { createContractCommitment(input: $i) { id fulfilment { state } } }`;
const CUTOFFS = `query($c: ID!) { contractCommitments(contractId: $c) { id cutoffs { month state } } }`;
const LIST = `query($c: ID!) { contractCommitments(contractId: $c) { id fulfilment { state unreachable ratio evaluatedAt } } }`;
const DECIDE = `mutation($id: ID!, $r: String!, $reason: String) { decideCommitment(commitmentId: $id, resolution: $r, reason: $reason) { resolution } }`;
const SUMMARY = `query($ids: [ID!]!) { commitmentShortfallSummary(counterpartyIds: $ids) { counterpartyId worstState worstRatio counts { unknown onTrack } evaluatedAt } }`;

const BRANDS = `query($c: ID!) { counterpartyBrandCommitments(counterpartyId: $c) { scope worstState consumed remaining } }`;

const day = (offset: number): string => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return d.toISOString().slice(0, 10);
};

const contractInput = (counterpartyId: string, name: string): Record<string, unknown> => ({
    counterpartyId,
    name,
    organizationId: 'access-org',
    priceTypeId: PRICE_TYPES.a,
    currency: 'RUB',
    contractDate: day(-10),
    validFrom: day(-10),
    validTo: day(300),
    paymentKind: 'bank',
    contractType: 'type-access',
    contractKind: 'kind-access',
    settlementMode: 'by-orders',
});

const commitment = (contractId: string): Record<string, unknown> => ({
    contractId,
    kind: 'volume',
    scope: 'contract',
    target: '500',
    mode: 'target',
    reason: 'access test',
});

describe('commitment fulfilment and shortfall summary', () => {
    let own: string;
    let ownCounterparty: string;
    let otherCounterparty: string;
    const admins: string[] = [];
    const roles: string[] = [];

    async function makeContract(counterparty: string, name: string): Promise<string> {
        const made = await admin<{ createContract: { id: string } }>(
            await staffToken('director'),
            CREATE,
            { i: contractInput(counterparty, name) },
        );
        expect(made.errors).toEqual([]);
        const id = made.data!.createContract.id;
        const added = await admin(await staffToken('director'), ADD, { i: commitment(id) });
        expect(added.errors).toEqual([]);
        return id;
    }

    beforeAll(async () => {
        ownCounterparty = seed().counterparties['a-own'];
        otherCounterparty = seed().counterparties['b-own'];
        own = await makeContract(ownCounterparty, 'fulfilment-own');
        await makeContract(otherCounterparty, 'fulfilment-other');
    });

    it('reads null fulfilment for a commitment the worker has not judged yet', async () => {
        const list = await admin<{ contractCommitments: Array<{ fulfilment: unknown }> }>(
            await staffToken('head-a'),
            LIST,
            { c: own },
        );
        expect(list.errors).toEqual([]);
        expect(list.data!.contractCommitments.length).toBeGreaterThan(0);
        expect(list.data!.contractCommitments.every(c => c.fulfilment === null)).toBe(true);
    });

    it('answers the summary only for counterparties the caller can see, a gap as UNKNOWN', async () => {
        const result = await admin<{
            commitmentShortfallSummary: Array<{
                counterpartyId: string;
                worstState: string;
                counts: { unknown: number; onTrack: number };
            }>;
        }>(await staffToken('manager-a'), SUMMARY, { ids: [ownCounterparty, otherCounterparty] });
        expect(result.errors).toEqual([]);
        const rows = result.data!.commitmentShortfallSummary;
        expect(rows.map(r => r.counterpartyId)).toEqual([ownCounterparty]);
        expect(rows[0].worstState).toBe('UNKNOWN');
        expect(rows[0].counts.onTrack).toBe(0);
        const all = await admin<{ commitmentShortfallSummary: Array<{ counterpartyId: string }> }>(
            await staffToken('director'),
            SUMMARY,
            { ids: [ownCounterparty, otherCounterparty] },
        );
        expect(all.data!.commitmentShortfallSummary.map(r => r.counterpartyId).sort()).toEqual(
            [ownCounterparty, otherCounterparty].sort(),
        );
    });

    it('gives the per-brand roll-up only for a counterparty the caller can see', async () => {
        type Rows = { counterpartyBrandCommitments: Array<{ scope: string; worstState: string }> };
        const own1 = await admin<Rows>(await staffToken('manager-a'), BRANDS, {
            c: ownCounterparty,
        });
        expect(own1.errors).toEqual([]);
        expect(own1.data!.counterpartyBrandCommitments).toEqual([
            expect.objectContaining({ scope: 'contract', worstState: 'UNKNOWN' }),
        ]);
        const stranger = await admin<Rows>(await staffToken('manager-a'), BRANDS, {
            c: otherCounterparty,
        });
        expect(stranger.errors).toEqual([]);
        expect(stranger.data!.counterpartyBrandCommitments).toEqual([]);
    });

    it('ignores an id outside the integer range instead of failing', async () => {
        const result = await admin<{
            commitmentShortfallSummary: Array<{ counterpartyId: string }>;
        }>(await staffToken('director'), SUMMARY, {
            ids: ['99999999999999999999', ownCounterparty],
        });
        expect(result.errors).toEqual([]);
        expect(result.data!.commitmentShortfallSummary.map(r => r.counterpartyId)).toEqual([
            ownCounterparty,
        ]);
    });

    it('refuses more than 200 ids as too large', async () => {
        const ids = Array.from({ length: 201 }, (_, i) => String(i + 1));
        const result = await admin(await staffToken('director'), SUMMARY, { ids });
        expect(result.errors[0]).toMatch(/too large/i);
    });

    it('reads no cut-offs for a commitment the worker has not judged, with the right', async () => {
        const list = await admin<{ contractCommitments: Array<{ cutoffs: unknown[] }> }>(
            await staffToken('director'),
            CUTOFFS,
            { c: own },
        );
        expect(list.data!.contractCommitments.every(c => c.cutoffs.length === 0)).toBe(true);
    });

    it('refuses the summary and the fulfilment field without ReadCounterparty', async () => {
        const base = inject('accessBaseUrl');
        const root = await staffToken('superadmin');
        const call = <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
            gqlOk<T>(base, 'admin-api', query, variables, root);
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            {
                i: {
                    code: 'fulfilment-writer',
                    description: 'r',
                    permissions: ['ManageContracts'],
                },
            },
        );
        roles.push(role.createRole.id);
        await call(
            `mutation($r: String!, $c: String!) { setRoleAccessScopeConfig(roleCode: $r, accessScopeConfig: $c) }`,
            {
                r: 'fulfilment-writer',
                c: JSON.stringify({ counterparty: 'all', order: 'all', proformaInvoice: 'all' }),
            },
        );
        const made = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Fulfilment',
                    lastName: 'Writer',
                    emailAddress: 'fulfilment-writer@access.test',
                    password: 'access-test-password',
                    roleIds: [role.createRole.id],
                },
            },
        );
        admins.push(made.createAdministrator.id);
        const token = await login(
            base,
            'admin-api',
            'fulfilment-writer@access.test',
            'access-test-password',
        );
        expect((await admin(token, SUMMARY, { ids: [ownCounterparty] })).errors[0]).toMatch(DENIED);
        expect((await admin(token, BRANDS, { c: ownCounterparty })).errors[0]).toMatch(DENIED);
        expect((await admin(token, ADD_WITH_FULFILMENT, { i: commitment(own) })).errors[0]).toMatch(
            DENIED,
        );
        expect((await admin(token, CUTOFFS, { c: own })).errors[0]).toMatch(DENIED);
        expect((await admin(token, ADD, { i: commitment(own) })).errors).toEqual([]);
    });

    it('decides only visible commitments, with ManageContracts; nothing to decide without a fact', async () => {
        const list = await admin<{ contractCommitments: Array<{ id: string }> }>(
            await staffToken('director'),
            LIST,
            { c: own },
        );
        const id = list.data!.contractCommitments[0].id;
        const owner = await admin(await staffToken('manager-a'), DECIDE, { id, r: 'terminated' });
        expect(owner.errors[0]).toMatch(/not judged unreachable/i);
        const stranger = await admin(await staffToken('manager-b'), DECIDE, {
            id,
            r: 'terminated',
        });
        expect(stranger.errors[0]).toMatch(/not found/i);
        const kept = await admin(await staffToken('director'), DECIDE, { id, r: 'kept' });
        expect(kept.errors[0]).toMatch(/needs a reason/i);

        const base = inject('accessBaseUrl');
        const root = await staffToken('superadmin');
        const call = <T>(query: string, variables?: Record<string, unknown>): Promise<T> =>
            gqlOk<T>(base, 'admin-api', query, variables, root);
        const role = await call<{ createRole: { id: string } }>(
            `mutation($i: CreateRoleInput!) { createRole(input: $i) { id } }`,
            { i: { code: 'decide-reader', description: 'r', permissions: ['ReadCounterparty'] } },
        );
        roles.push(role.createRole.id);
        await call(
            `mutation($r: String!, $c: String!) { setRoleAccessScopeConfig(roleCode: $r, accessScopeConfig: $c) }`,
            {
                r: 'decide-reader',
                c: JSON.stringify({ counterparty: 'all', order: 'all', proformaInvoice: 'all' }),
            },
        );
        const made = await call<{ createAdministrator: { id: string } }>(
            `mutation($i: CreateAdministratorInput!) { createAdministrator(input: $i) { id } }`,
            {
                i: {
                    firstName: 'Decide',
                    lastName: 'Reader',
                    emailAddress: 'decide-reader@access.test',
                    password: 'access-test-password',
                    roleIds: [role.createRole.id],
                },
            },
        );
        admins.push(made.createAdministrator.id);
        const token = await login(
            base,
            'admin-api',
            'decide-reader@access.test',
            'access-test-password',
        );
        expect((await admin(token, DECIDE, { id, r: 'terminated' })).errors[0]).toMatch(DENIED);
    });

    afterAll(async () => {
        const root = await staffToken('superadmin');
        const call = (query: string, variables: Record<string, unknown>): Promise<unknown> =>
            gqlOk(inject('accessBaseUrl'), 'admin-api', query, variables, root);
        for (const id of admins)
            await call(`mutation($id: ID!) { deleteAdministrator(id: $id) { result } }`, { id });
        for (const id of roles)
            await call(`mutation($id: ID!) { deleteRole(id: $id) { result } }`, { id });
    });
});
