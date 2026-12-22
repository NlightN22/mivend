import { describe, expect, it } from 'vitest';
import type { RequestContext } from '@vendure/core';

import { RebateSettlementResendSender } from '../rebate-settlement-resend.sender';

const ctx = {} as RequestContext;
const PARENT = '11111111-1111-4111-8111-111111111111';
const P1 = '22222222-2222-4222-8222-222222222221';
const P2 = '22222222-2222-4222-8222-222222222222';

const header = (uuid: string): Record<string, unknown> => ({
    type: 'ready',
    settlementUuid: uuid,
    parentSettlementUuid: PARENT,
});
const chunk = (uuid: string): Record<string, unknown> => ({
    type: 'lines',
    settlementUuid: uuid,
    chunkIndex: 0,
});

// Newest first, as the outbox query answers; part 1 is posted, part 2 was refused.
async function resent(done: string[]): Promise<Array<Record<string, unknown>>> {
    const connection = {
        getRepository: () => ({
            query: async (sql: string) =>
                sql.includes('rebate_settlement_part')
                    ? done.map(uuid => ({ uuid }))
                    : [header(P2), chunk(P2), header(P1), chunk(P1)].map(payload => ({ payload })),
        }),
    };
    let sent: Array<{ payload: Record<string, unknown> }> = [];
    const gateway = {
        enqueue: async (
            _c: unknown,
            input: { build: (c: unknown) => Promise<{ kind: string; events?: typeof sent }> },
        ) => {
            const built = await input.build(ctx);
            sent = built.events ?? [];
            return 'queued';
        },
    };
    const sender = new RebateSettlementResendSender(
        connection as never,
        gateway as never,
        {} as never,
        {} as never,
    );
    await sender.requeue(ctx, PARENT);
    return sent.map(e => e.payload);
}

describe('RebateSettlementResendSender with parts', () => {
    it('sends again only the parts the ERP did not take', async () => {
        const events = await resent([P1]);
        expect(events.map(e => [e.type, e.settlementUuid])).toEqual([
            ['lines', P2],
            ['ready', P2],
        ]);
    });

    it('sends every part when none was taken', async () => {
        expect((await resent([])).map(e => e.settlementUuid).sort()).toEqual([P1, P1, P2, P2]);
    });
});
