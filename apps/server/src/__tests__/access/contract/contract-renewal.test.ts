import { beforeAll, describe, expect, it } from 'vitest';

import { DENIED, admin, seed, staffToken } from '../harness/actors';
import { PRICE_TYPES, type ActorKey } from '../seed/fixture-plan';

const CREATE = `mutation($i: CreateContractInput!) { createContract(input: $i) { id } }`;
const RENEW = `mutation($id: ID!, $m: Int, $d: String) { renewContract(id: $id, termMonths: $m, validTo: $d) { id version validTo } }`;
const EXPIRING = `query { contractsExpiring(withinDays: 60, options: { take: 100 }) { totalItems items { id } } }`;
const AMENDMENTS = `query($id: ID!) { contractAmendments(contractId: $id) { type number beforeValues afterValues } }`;
const PREVIEW = `mutation($p: JSON, $s: BulkSelectionInput!) { previewBulkBatch(type: "renewContracts", parameters: $p, selection: $s) { uuid } }`;
const ITEMS = `query($u: String!) { bulkBatchItems(uuid: $u) { items { targetId previewOutcome previewReasonCode } } }`;

const day = (offset: number): string => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return d.toISOString().slice(0, 10);
};

const input = (counterpartyId: string, name: string): Record<string, unknown> => ({
    counterpartyId,
    name,
    organizationId: 'access-org',
    priceTypeId: PRICE_TYPES.a,
    currency: 'RUB',
    contractDate: day(-100),
    validFrom: day(-100),
    validTo: day(10),
    paymentKind: 'bank',
    contractType: 'type-access',
    contractKind: 'kind-access',
    settlementMode: 'by-orders',
});

const WRITERS: ActorKey[] = ['operator-a', 'manager-a', 'head-a', 'director'];

describe('contract renewal', () => {
    const ids: Record<'own' | 'other', string[]> = { own: [], other: [] };
    let ownA: string;
    let ownB: string;

    async function make(counterparty: string, name: string): Promise<string> {
        const made = await admin<{ createContract: { id: string } }>(
            await staffToken('director'),
            CREATE,
            { i: input(counterparty, name) },
        );
        expect(made.errors).toEqual([]);
        return made.data!.createContract.id;
    }

    beforeAll(async () => {
        ownA = seed().counterparties['a-own'];
        ownB = seed().counterparties['b-own'];
        for (let i = 0; i <= WRITERS.length; i++) ids.own.push(await make(ownA, `renew-own-${i}`));
        ids.other.push(await make(ownB, 'renew-other'));
    });

    it.each(WRITERS)(
        'lets %s renew a contract of a visible client and see its amendment',
        async key => {
            const token = await staffToken(key);
            const id = ids.own[WRITERS.indexOf(key)];
            const renewed = await admin<{ renewContract: { version: number; validTo: string } }>(
                token,
                RENEW,
                {
                    id,
                    m: 6,
                },
            );
            expect(renewed.errors).toEqual([]);
            expect(renewed.data!.renewContract.version).toBe(2);
            const history = await admin<{ contractAmendments: Array<{ type: string }> }>(
                token,
                AMENDMENTS,
                { id },
            );
            expect(history.data!.contractAmendments.map(a => a.type)).toEqual(['extension']);
        },
    );

    it.each(['manager-b', 'head-b'] as ActorKey[])(
        'refuses %s a contract of a client out of reach, in renewal, amendments and the worklist',
        async key => {
            const token = await staffToken(key);
            const id = ids.own[0];
            expect((await admin(token, RENEW, { id, m: 3 })).errors[0]).toMatch(/not found/i);
            const history = await admin<{ contractAmendments: unknown[] }>(token, AMENDMENTS, {
                id,
            });
            expect(history.data!.contractAmendments).toEqual([]);
            const worklist = await admin<{ contractsExpiring: { items: Array<{ id: string }> } }>(
                token,
                EXPIRING,
            );
            expect(worklist.data!.contractsExpiring.items.map(i => i.id)).not.toContain(
                ids.own[WRITERS.length],
            );
        },
    );

    it('serves the worklist only for visible counterparties', async () => {
        const worklist = await admin<{ contractsExpiring: { items: Array<{ id: string }> } }>(
            await staffToken('head-a'),
            EXPIRING,
        );
        const listed = worklist.data!.contractsExpiring.items.map(i => i.id);
        expect(listed).toContain(ids.own[WRITERS.length]);
        expect(listed).not.toContain(ids.other[0]);
    });

    it('offers the bulk renewal to heads only, and reviews only contracts in scope', async () => {
        for (const key of ['operator-a', 'manager-a'] as ActorKey[]) {
            const attempt = await admin(await staffToken(key), PREVIEW, {
                p: { termMonths: 3 },
                s: { ids: [ids.own[0]] },
            });
            expect(attempt.errors.join()).toMatch(DENIED);
        }
        const token = await staffToken('head-a');
        const preview = await admin<{ previewBulkBatch: { uuid: string } }>(token, PREVIEW, {
            p: { termMonths: 3 },
            s: { ids: [...ids.own, ...ids.other] },
        });
        expect(preview.errors).toEqual([]);
        const items = await admin<{ bulkBatchItems: { items: Array<{ targetId: string }> } }>(
            token,
            ITEMS,
            {
                u: preview.data!.previewBulkBatch.uuid,
            },
        );
        const seen = items.data!.bulkBatchItems.items.map(i => i.targetId);
        expect(seen).not.toContain(ids.other[0]);
        expect(seen).toEqual(expect.arrayContaining(ids.own));
    });
});
