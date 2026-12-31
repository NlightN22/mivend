import { describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';
import type { OutboundLine, RebateSettlementOutbound } from '@mivend/plugin-rebate';

import { RebateSettlementReadyBuilder } from '../rebate-settlement-ready.builder';

const ctx = {} as RequestContext;
const settlement = (patch: Partial<RebateSettlementOutbound> = {}): RebateSettlementOutbound => ({
    settlementUuid: '11111111-1111-4111-8111-111111111111',
    settlementNumber: '1000000001',
    version: 1,
    agreementUuid: '22222222-2222-4222-8222-222222222222',
    agreementNumber: '1000000002',
    partnerUuid: '33333333-3333-4333-8333-333333333333',
    counterpartyErpIds: ['c1', 'c2'],
    recipientErpId: 'c9',
    recipientContractErpId: 'k9',
    recipientContractCurrencyMismatch: false,
    kind: 'regular',
    linkedSettlementUuid: null,
    linkedSettlementNumber: null,
    organizationIds: ['org-1'],
    periodFrom: '2027-01-01',
    periodTo: '2027-03-31',
    currencyCode: 'RUB',
    factBase: 1_000_000,
    ratePercent: '2.0000',
    settledBefore: 0,
    amount: 20_000,
    createdAt: new Date('2027-04-01T00:00:00Z'),
    ...patch,
});

const pick = (erpId: string | null, currencyMismatch = false): unknown => ({
    erpId,
    currencyMismatch,
});

interface PartFixture {
    uuid: string;
    number: string;
    organizationId: string;
    amount: number;
    lines: OutboundLine[];
}

const saleLine = (n: number): OutboundLine => ({
    documentId: `doc-${n}`,
    documentType: 'sale',
    productErpId: 'p1',
    quantity: '1.000',
    baseAmount: 100,
    rebateAmount: 2,
});

function builder(
    value: RebateSettlementOutbound | null,
    queued = false,
    lines: OutboundLine[] = [saleLine(1)],
    parts: unknown = {
        partsOf: async () => null,
        recipientContract: async () => pick('k-org'),
        linkedDocumentUuid: async (_c: unknown, uuid: string) => uuid,
    },
): RebateSettlementReadyBuilder {
    const connection = {
        getRepository: () => ({ query: async () => (queued ? [{ id: 1 }] : []) }),
    };
    return new RebateSettlementReadyBuilder(
        connection as never,
        { load: async () => value, loadLines: async () => lines } as never,
        parts as never,
    );
}

describe('RebateSettlementReadyBuilder', () => {
    it('builds one ready event keyed by the settlement uuid', async () => {
        const result = await builder(settlement()).build(ctx, 'x');
        expect(result.kind).toBe('send');
        if (result.kind !== 'send') return;
        expect(result.events).toHaveLength(2);
        expect(result.events[0].payload).toMatchObject({
            type: 'lines',
            chunkIndex: 0,
            chunkCount: 1,
        });
        expect(result.events[1].payload).toMatchObject({
            type: 'ready',
            lineCount: 1,
            recipientContractId: 'k9',
            settlementUuid: '11111111-1111-4111-8111-111111111111',
            counterpartyIds: ['c1', 'c2'],
            recipientCounterpartyId: 'c9',
            organizationId: 'org-1',
            amount: 20_000,
            ratePercent: '2.0000',
            createdAt: '2027-04-01T00:00:00.000Z',
        });
    });

    it('records a skip with the reason instead of sending an ambiguous settlement', async () => {
        const noOrg = await builder(settlement({ organizationIds: [] })).build(ctx, 'x');
        const twoOrgs = await builder(settlement({ organizationIds: ['a', 'b'] })).build(ctx, 'x');
        const noCounterparty = await builder(settlement({ counterpartyErpIds: [] })).build(
            ctx,
            'x',
        );
        const noRecipient = await builder(settlement({ recipientErpId: null })).build(ctx, 'x');
        const noContract = await builder(settlement({ recipientContractErpId: null })).build(
            ctx,
            'x',
        );
        const missing = await builder(null).build(ctx, 'x');
        for (const result of [noOrg, twoOrgs, noCounterparty, noRecipient, noContract, missing])
            expect(result.kind).toBe('skip');
    });

    it('does not queue a second event for a settlement that is queued or sent', async () => {
        expect((await builder(settlement(), true).build(ctx, 'x')).kind).toBe('noop');
    });

    it('sends the lines in chunks of 2000 before the header', async () => {
        const lines = Array.from({ length: 4001 }, (_, i) => saleLine(i));
        const result = await builder(settlement(), false, lines).build(ctx, 'x');
        if (result.kind !== 'send') throw new Error('expected send');
        expect(result.events.map(e => e.payload.type)).toEqual([
            'lines',
            'lines',
            'lines',
            'ready',
        ]);
        const sizes = result.events.slice(0, 3).map(e => (e.payload.lines as unknown[]).length);
        expect(sizes).toEqual([2000, 2000, 1]);
        expect(result.events.slice(0, 3).map(e => e.payload.chunkIndex)).toEqual([0, 1, 2]);
        expect(result.events[3].payload.lineCount).toBe(4001);
    });

    it('builds a recovery header that names the settlement it withholds from', async () => {
        const recovery = settlement({
            kind: 'recovery',
            linkedSettlementUuid: '44444444-4444-4444-8444-444444444444',
            linkedSettlementNumber: '1000000000',
            version: 2,
            amount: -8_000,
        });
        const result = await builder(recovery, false, [
            {
                ...saleLine(1),
                documentType: 'return',
                baseDocumentId: 'doc-0',
                baseAmount: -100,
                rebateAmount: -8_000,
            },
        ]).build(ctx, 'x');
        if (result.kind !== 'send') throw new Error('expected send');
        const header = result.events[result.events.length - 1].payload;
        expect(header).toMatchObject({
            type: 'recovery',
            version: 2,
            amount: -8_000,
            linkedSettlementNumber: '1000000000',
            lineCount: 1,
        });
        expect(header).not.toHaveProperty('settledBefore');
        expect(header).not.toHaveProperty('factBase');
    });

    it('skips a settlement without lines', async () => {
        expect((await builder(settlement(), false, []).build(ctx, 'x')).kind).toBe('skip');
    });

    it('sends one document per organization, keyed by its own uuid, and the amounts add up to the settlement', async () => {
        const part = (n: number, amount: number): PartFixture => ({
            uuid: `5000000${n}-0000-5000-8000-000000000000`,
            number: `1000000001-0${n}`,
            organizationId: `org-${n}`,
            amount,
            lines: [{ ...saleLine(n), rebateAmount: amount }],
        });
        const parts = [part(1, 9_000), part(2, 7_000), part(3, 4_000)];
        const result = await builder(
            settlement({ organizationIds: ['org-1', 'org-2', 'org-3'], amount: 20_000 }),
            false,
            [saleLine(1)],
            {
                partsOf: async () => parts,
                linkedDocumentUuid: async (_c: unknown, _u: string, org: string) => `doc-of-${org}`,
                recipientContract: async (_c: unknown, _r: string, org: string): Promise<unknown> =>
                    pick(`k-${org}`),
            },
        ).build(ctx, 'x');
        if (result.kind !== 'send') throw new Error('expected send');
        const headers = result.events.map(e => e.payload).filter(p => p.type === 'ready');
        expect(headers.map(h => h.settlementUuid)).toEqual(parts.map(p => p.uuid));
        expect(headers.map(h => h.settlementNumber)).toEqual(parts.map(p => p.number));
        expect(
            headers.every(h => h.parentSettlementUuid === '11111111-1111-4111-8111-111111111111'),
        ).toBe(true);
        expect(headers.map(h => h.recipientContractId)).toEqual(['k-org-1', 'k-org-2', 'k-org-3']);
        expect(headers.reduce((t, h) => t + (h.amount as number), 0)).toBe(20_000);
    });

    it('skips a settlement with a line that belongs to no organization', async () => {
        const result = await builder(settlement({ organizationIds: ['a', 'b'] })).build(ctx, 'x');
        expect(result.kind).toBe('skip');
    });

    it('names in a recovery the document of the same organization of the settlement it withholds from', async () => {
        const part = (n: number): PartFixture => ({
            uuid: `5000000${n}-0000-5000-8000-000000000000`,
            number: `1000000001-0${n}`,
            organizationId: `org-${n}`,
            amount: -3,
            lines: [
                {
                    ...saleLine(n),
                    documentType: 'return' as const,
                    baseDocumentId: 'd',
                    rebateAmount: -3,
                },
            ],
        });
        const result = await builder(
            settlement({
                kind: 'recovery',
                linkedSettlementUuid: '44444444-4444-4444-8444-444444444444',
                linkedSettlementNumber: '1000000000',
                organizationIds: ['org-1', 'org-2'],
                amount: -6,
            }),
            false,
            [saleLine(1)],
            {
                partsOf: async () => [part(1), part(2)],
                recipientContract: async () => pick('k'),
                linkedDocumentUuid: async (_c: unknown, _u: string, org: string) => `doc-of-${org}`,
            },
        ).build(ctx, 'x');
        if (result.kind !== 'send') throw new Error('expected send');
        const headers = result.events.map(e => e.payload).filter(p => p.type === 'recovery');
        expect(headers.map(h => h.linkedSettlementUuid)).toEqual(['doc-of-org-1', 'doc-of-org-2']);
    });
    it('carries per document the organization, the contract, the lines count and an amount equal to its lines', async () => {
        const part = (n: number, count: number): PartFixture => {
            const lines = Array.from({ length: count }, (_, k) => ({
                ...saleLine(n * 10 + k),
                rebateAmount: 5,
            }));
            return {
                uuid: `5000000${n}-0000-5000-8000-000000000000`,
                number: `1000000001-0${n}`,
                organizationId: `org-${n}`,
                amount: 5 * count,
                lines,
            };
        };
        const result = await builder(
            settlement({ organizationIds: ['org-1', 'org-2'], amount: 25 }),
            false,
            [saleLine(1)],
            {
                partsOf: async () => [part(1, 2), part(2, 3)],
                recipientContract: async (_c: unknown, _r: string, org: string): Promise<unknown> =>
                    pick(`k-${org}`),
                linkedDocumentUuid: async (_c: unknown, uuid: string) => uuid,
            },
        ).build(ctx, 'x');
        if (result.kind !== 'send') throw new Error('expected send');
        const payloads = result.events.map(e => e.payload);
        for (const header of payloads.filter(p => p.type === 'ready')) {
            const own = payloads.filter(
                p => p.type === 'lines' && p.settlementUuid === header.settlementUuid,
            );
            const lines = own.flatMap(p => p.lines as OutboundLine[]);
            expect(header.lineCount).toBe(lines.length);
            expect(lines.reduce((t, l) => t + l.rebateAmount, 0)).toBe(header.amount);
            expect(header.recipientContractId).toBe(`k-${header.organizationId}`);
            expect(header.currencyCode).toBe('RUB');
        }
    });

    it('sends a single-organization header with the organization and contract of the settlement', async () => {
        const result = await builder(settlement()).build(ctx, 'x');
        if (result.kind !== 'send') throw new Error('expected send');
        expect(result.events[1].payload).toMatchObject({
            organizationId: 'org-1',
            recipientContractId: 'k9',
            amount: 20_000,
            lineCount: 1,
        });
    });

    it('skips when the recipient has no contract with the organization', async () => {
        const result = await builder(
            settlement({ organizationIds: ['org-1', 'org-2'] }),
            false,
            [saleLine(1)],
            {
                partsOf: async () => [
                    {
                        uuid: 'u',
                        number: 'n',
                        organizationId: 'org-1',
                        amount: 2,
                        lines: [saleLine(1)],
                    },
                ],
                recipientContract: async () => pick(null),
                linkedDocumentUuid: async () => null,
            },
        ).build(ctx, 'x');
        expect(result.kind).toBe('skip');
    });

    it('skips with the currency reason when the recipient contract has another currency', async () => {
        const single = await builder(
            settlement({ recipientContractErpId: null, recipientContractCurrencyMismatch: true }),
        ).build(ctx, 'x');
        const parted = await builder(
            settlement({ organizationIds: ['org-1', 'org-2'] }),
            false,
            [saleLine(1)],
            {
                partsOf: async () => [
                    {
                        uuid: 'u',
                        number: 'n',
                        organizationId: 'org-1',
                        amount: 2,
                        lines: [saleLine(1)],
                    },
                ],
                recipientContract: async () => pick(null, true),
                linkedDocumentUuid: async () => null,
            },
        ).build(ctx, 'x');
        for (const result of [single, parted]) {
            if (result.kind !== 'skip') throw new Error('expected skip');
            expect(result.reason).toContain('in the currency of the settlement');
        }
    });
});
