import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';

const query = vi.hoisted(() => vi.fn());
vi.mock('shared', async importOriginal => ({
    ...(await importOriginal<object>()),
    ctxQuery: query,
    withAggregateLock: async (
        _c: unknown,
        ctx: RequestContext,
        _k: string,
        work: (c: RequestContext) => Promise<unknown>,
    ) => work(ctx),
}));
vi.mock('@mivend/plugin-documents', () => ({ EquipmentSettlementApplyService: class {} }));

import { EquipmentSettlementResultHandler } from '../../equipment-settlement/equipment-settlement-result.handler';

const ctx = {} as RequestContext;
const ACT = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const request = { id: 1, uuid: 'r1', documentUuid: ACT, status: 'accepted' };

function message(eventType: string, outcome: string, entityId = ACT): string {
    return JSON.stringify({
        eventId: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
        eventType,
        schemaVersion: 1,
        occurredAt: '2031-01-01T00:00:00Z',
        correlationId: 'c',
        entityId,
        entityVersion: 1,
        payload: { approvalId: 'ap1', requestId: 'rq1', outcome, decisions: [] },
    });
}

interface Harness {
    handler: EquipmentSettlementResultHandler;
    applyResult: ReturnType<typeof vi.fn>;
    insert: { values: ReturnType<typeof vi.fn> };
    completed: () => boolean;
}

function setup(applied: unknown = { kind: 'settled' }): Harness {
    query.mockReset();
    query.mockImplementation(async (_c: unknown, _x: unknown, sql: string) =>
        sql.startsWith('SELECT') ? [request] : [],
    );
    const applyResult = vi.fn(async () => applied);
    const insert = { values: vi.fn().mockReturnThis(), orIgnore: vi.fn().mockReturnThis() } as {
        values: ReturnType<typeof vi.fn>;
        orIgnore: ReturnType<typeof vi.fn>;
        execute?: () => Promise<unknown>;
        insert?: () => unknown;
    };
    insert.insert = () => insert;
    insert.execute = async () => ({ raw: [{}] });
    const connection = { getRepository: () => ({ createQueryBuilder: () => insert }) };
    const handler = new EquipmentSettlementResultHandler(
        connection as never,
        {
            applyResult,
        } as never,
    );
    const completed = (): boolean => query.mock.calls.some(c => String(c[2]).includes('UPDATE'));
    return { handler, applyResult, insert, completed };
}

describe('EquipmentSettlementResultHandler', () => {
    it.each([
        ['approval.completed', 'approved', 'approved'],
        ['approval.completed', 'rejected', 'rejected'],
        ['approval.cancelled', 'cancelled', 'cancelled'],
    ])('%s %s is applied and completes the request', async (type, outcome, expected) => {
        const { handler, applyResult, completed } = setup();
        expect(await handler.tryHandle(ctx, message(type, outcome))).toBe('applied');
        expect(applyResult).toHaveBeenCalledWith(ctx, ACT, expected);
        expect(completed()).toBe(true);
    });

    it('logs a returned approval as stale and leaves the act and the request untouched', async () => {
        const { handler, applyResult, completed } = setup();
        expect(await handler.tryHandle(ctx, message('approval.returned', 'returned'))).toBe(
            'stale',
        );
        expect(applyResult).not.toHaveBeenCalled();
        expect(completed()).toBe(false);
    });

    it('stores an unknown outcome as stale without applying it', async () => {
        const { handler, applyResult } = setup();
        expect(await handler.tryHandle(ctx, message('approval.completed', 'returned'))).toBe(
            'stale',
        );
        expect(applyResult).not.toHaveBeenCalled();
    });

    it('stores an approval as stale with the reason when nothing was applied', async () => {
        const reason = 'The act has no open annex or contract';
        const { handler, insert } = setup({ kind: 'ignored', reason });
        expect(await handler.tryHandle(ctx, message('approval.completed', 'approved'))).toBe(
            'stale',
        );
        expect(insert.values).toHaveBeenCalledWith(
            expect.objectContaining({ status: 'stale', reason }),
        );
    });
});
