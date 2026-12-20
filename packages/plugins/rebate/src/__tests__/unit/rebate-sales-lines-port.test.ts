import { describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { RebateSalesLinesPort } from '../../rebate-sales-lines';
import type { RebateSalesLinesSource, SalesLine, SalesLinesQuery } from '../../rebate-sales-lines';
import type { RebateTurnoverFilter } from '../../rebate-turnover-filter';

const ctx = {} as RequestContext;
const owner = { kind: 'agreement', uuid: 'a' } as const;
const query = { partnerUuid: 'p', currency: 'RUB', from: '2027-01-01', to: '2027-03-31' };
const row = (documentId: string, productErpId: string): SalesLine => ({
    documentId,
    documentType: 'sale',
    documentDate: '2027-01-02',
    documentNumber: null,
    baseDocumentId: null,
    productErpId,
    quantity: 1000,
    baseAmount: 100,
});

function port(
    filter: RebateTurnoverFilter | 'outside' | null | undefined,
    byBrand: Record<string, SalesLine[] | null>,
): { port: RebateSalesLinesPort; calls: SalesLinesQuery[] } {
    const calls: SalesLinesQuery[] = [];
    const source: RebateSalesLinesSource = {
        fetch: async (_c, q) => {
            calls.push(q);
            return byBrand[q.condition?.manufacturerIds?.[0] ?? 'all'] ?? null;
        },
    };
    const p = new RebateSalesLinesPort({
        useLines: () => undefined,
        linesScope: async () => filter,
    } as never);
    p.register(source);
    return { port: p, calls };
}

describe('RebateSalesLinesPort', () => {
    it('is unknown without a source, for an unnamed scope and when the source cannot say', async () => {
        const bare = new RebateSalesLinesPort({
            useLines: () => undefined,
            linesScope: async () => undefined,
        } as never);
        expect(await bare.lines(ctx, owner, query)).toBeNull();
        expect(await port('outside', {}).port.lines(ctx, owner, query)).toBeNull();
        expect(await port(null, {}).port.lines(ctx, owner, query)).toBeNull();
        expect(await port(undefined, {}).port.lines(ctx, owner, query)).toBeNull();
    });

    it('asks once without conditions and returns the lines as they are', async () => {
        const { port: p, calls } = port(undefined, { all: [row('d1', 'p1')] });
        expect(await p.lines(ctx, owner, query)).toEqual([row('d1', 'p1')]);
        expect(calls).toHaveLength(1);
    });

    it('unions the include conditions and removes the excluded lines', async () => {
        const filter: RebateTurnoverFilter = {
            counterpartyIds: [7],
            include: [{ manufacturerIds: ['a'] }, { manufacturerIds: ['b'] }],
            exclude: [{ manufacturerIds: ['x'] }],
        };
        const { port: p, calls } = port(filter, {
            a: [row('d1', 'p1'), row('d2', 'p2')],
            b: [row('d2', 'p2'), row('d3', 'p3')],
            x: [row('d2', 'p2')],
        });
        const lines = await p.lines(ctx, owner, query);
        expect(lines?.map(l => l.documentId).sort()).toEqual(['d1', 'd3']);
        expect(calls.every(c => c.counterpartyIds?.[0] === 7)).toBe(true);
    });

    it('is unknown when any of the conditions is unknown', async () => {
        const filter: RebateTurnoverFilter = {
            counterpartyIds: null,
            include: [{ manufacturerIds: ['a'] }],
            exclude: [{ manufacturerIds: ['x'] }],
        };
        expect(
            await port(filter, { a: [row('d1', 'p1')], x: null }).port.lines(ctx, owner, query),
        ).toBeNull();
    });

    it('narrows each item to the lines the document scope counts', async () => {
        const filter: RebateTurnoverFilter = {
            counterpartyIds: null,
            include: [],
            exclude: [{ manufacturerIds: ['x'] }],
        };
        const { port: p, calls } = port(filter, {
            all: [row('d1', 'p1'), row('d2', 'p2')],
            x: [row('d2', 'p2')],
            b: [row('d1', 'p1'), row('d2', 'p2')],
        });
        const out = await p.itemLines(ctx, owner, query, [{ kind: 'brand', erpId: 'b' }]);
        expect(out?.[0].map(l => l.documentId)).toEqual(['d1']);
        expect(calls.some(c => c.condition?.manufacturerIds?.[0] === 'b')).toBe(true);
    });

    it('asks only per item without a scope and is unknown when an item cannot be read', async () => {
        const { port: p, calls } = port(undefined, { b: [row('d1', 'p1')], c: null });
        expect(await p.itemLines(ctx, owner, query, [{ kind: 'brand', erpId: 'b' }])).toEqual([
            [row('d1', 'p1')],
        ]);
        expect(calls).toHaveLength(1);
        expect(await p.itemLines(ctx, owner, query, [{ kind: 'brand', erpId: 'c' }])).toBeNull();
    });
});
