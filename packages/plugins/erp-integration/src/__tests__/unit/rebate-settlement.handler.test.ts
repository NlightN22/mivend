import type { RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';

import { RebateSettlementHandler } from '../../handlers/rebate-settlement.handler';
import { NonRetryableInboundError } from '../../non-retryable-inbound-error';

const ctx = {} as RequestContext;
const UUID = '55555555-5555-4555-8555-555555555555';
const payload = {
    type: 'accepted',
    eventId: 'e-1',
    settlementUuid: UUID,
    version: 1,
    occurredAt: '2026-12-14T10:00:00Z',
};

const setup = (
    outcome: string,
): { handler: RebateSettlementHandler; apply: ReturnType<typeof vi.fn> } => {
    const apply = vi.fn(async () => outcome);
    return { handler: new RebateSettlementHandler({ apply } as never), apply };
};

describe('RebateSettlementHandler', () => {
    it('passes the fact to the status service and reports applied', async () => {
        const { handler, apply } = setup('applied');
        expect(await handler.apply(ctx, UUID, payload)).toEqual({ kind: 'applied' });
        expect(apply).toHaveBeenCalledWith(ctx, UUID, { type: 'accepted', version: 1 });
    });

    it.each([
        ['ignored', 'is not newer'],
        ['unknown-settlement', 'unknown settlement'],
    ])('records %s as a noop with its reason', async (outcome, text) => {
        const { handler } = setup(outcome);
        const result = await handler.apply(ctx, UUID, payload);
        expect(result).toMatchObject({ kind: 'noop' });
        expect((result as { reason: string }).reason).toContain(text);
    });

    it('fails a stored payload that is not a fact without retries', async () => {
        const { handler, apply } = setup('applied');
        await expect(handler.apply(ctx, UUID, { type: 'accepted' })).rejects.toBeInstanceOf(
            NonRetryableInboundError,
        );
        expect(apply).not.toHaveBeenCalled();
    });
});
