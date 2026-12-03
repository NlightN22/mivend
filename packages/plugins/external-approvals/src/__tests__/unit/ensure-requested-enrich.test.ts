import { beforeEach, describe, expect, it, vi } from 'vitest';

interface Row {
    orderUuid: string;
    approvalType: string;
    version: number;
    bodyHash: string;
    requestBody?: Record<string, unknown>;
}
const state = vi.hoisted(() => ({ locked: false }));
const rows: Row[] = [];

const stateWrites: string[] = [];

vi.mock('shared', async importOriginal => ({
    ...(await importOriginal<object>()),
    withAggregateLock: async (
        _c: unknown,
        ctx: unknown,
        _k: string,
        work: (x: unknown) => unknown,
    ) => {
        state.locked = true;
        try {
            return await work(ctx);
        } finally {
            state.locked = false;
        }
    },
    ctxQuery: async (_c: unknown, _ctx: unknown, _sql: string, params: string[]) =>
        rows
            .filter(r => r.orderUuid === params[0] && r.approvalType === params[1])
            .sort((a, b) => b.version - a.version)
            .slice(0, 1),
}));
vi.mock('../../order-approval-state', () => ({
    stateAfter: (s: string) => s,
    writeOrderApprovalState: async (_c: unknown, _ctx: unknown, id: number) => {
        stateWrites.push(String(id));
    },
}));

import type { ApprovalKind } from '../../approval-kind';
import { ExternalApprovalRequestService } from '../../external-approval-request.service';

import { floorFacts } from '../fixtures/floor-facts';
import { buildFloorRequestBody } from '../../floor-request-body';
import { FloorPurchasesService } from '../../floor-purchases.service';

function service(kinds: ApprovalKind[]): ExternalApprovalRequestService {
    const insert = {
        values: (v: Row) => ({
            orIgnore: () => ({
                execute: async () => {
                    rows.push(v);
                    return { raw: [{ id: rows.length }] };
                },
            }),
        }),
    };
    const connection = {
        getRepository: () => ({ createQueryBuilder: () => ({ insert: () => insert }) }),
    };
    return new ExternalApprovalRequestService(
        connection as never,
        kinds,
        { next: async () => '0000001' } as never,
        { instanceType: 'central' },
        { softReserveOrder: async () => 0 } as never,
    );
}

const ctx = {} as never;

const options = { sourceId: 'mivend' };

function floorKind(enrich: ApprovalKind['enrich']): ApprovalKind {
    return {
        approvalType: 'price.below-floor',
        load: async () => ({
            required: true,
            orderId: 7,
            orderUuid: 'order-uuid-1',
            approvalState: 'NOT_REQUIRED',
            facts: { ...floorFacts, counterpartyId: 42 },
        }),
        enrich,
        buildBody: (facts, version) => buildFloorRequestBody(facts as never, version, options),
        findUnrequested: async () => [],
    };
}

const realEnrich = (sales: () => Promise<unknown>, lines: () => Promise<unknown>) => {
    const purchases = new FloorPurchasesService(
        { forCounterparty: sales } as never,
        { forProducts: lines } as never,
    );
    return (c: never, f: unknown) => purchases.enrich(c, f as never, undefined);
};

describe('ensureRequested enrichment', () => {
    beforeEach(() => {
        rows.length = 0;
    });

    it('enriches outside the lock and stores the enriched body', async () => {
        const seen: boolean[] = [];
        const enrich = realEnrich(
            async () => ({ netSalesRub: '5.00', realizationCount: 1 }),
            async () => [],
        );
        const kind = floorKind(async (c, f) => {
            seen.push(state.locked);
            return enrich(c as never, f);
        });
        expect(await service([kind]).ensureRequested(ctx, 7)).toBe('created');
        expect(seen).toEqual([false]);
        expect(rows[0].requestBody).toHaveProperty('clientPurchases');
    });

    it('never enriches when the latest version is unchanged', async () => {
        const enrich = vi.fn(async (_c: unknown, f: unknown) => f);
        const svc = service([floorKind(enrich)]);
        await svc.ensureRequested(ctx, 7);
        enrich.mockClear();
        expect(await svc.ensureRequested(ctx, 7)).toBe('unchanged');
        expect(enrich).not.toHaveBeenCalled();
    });

    it('still stores the request without the fields when the SQL throws and analytics does not answer', async () => {
        const kind = floorKind(
            realEnrich(
                async () => null,
                async () => {
                    throw new Error('statement timeout');
                },
            ),
        );
        expect(await service([kind]).ensureRequested(ctx, 7)).toBe('created');
        const body = rows[0].requestBody as { lines: object[] };
        expect(body).not.toHaveProperty('clientPurchases');
        expect(body.lines[0]).not.toHaveProperty('purchases');
    });
});
