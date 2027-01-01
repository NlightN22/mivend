import { describe, expect, it, vi } from 'vitest';
import type { RequestContext, TransactionalConnection } from '@vendure/core';

import { RebateSettlementSkipReasonResolver } from '../../rebate-settlement-skip-reason.resolver';

const UUID = '11111111-1111-4111-8111-111111111111';
const ctx = {} as RequestContext;

function resolverWith(rows: object[]): {
    resolver: RebateSettlementSkipReasonResolver;
    query: ReturnType<typeof vi.fn>;
} {
    const query = vi.fn().mockResolvedValue(rows);
    const connection = { getRepository: () => ({ query }) } as unknown as TransactionalConnection;
    return { resolver: new RebateSettlementSkipReasonResolver(connection), query };
}

describe('RebateSettlementSkipReasonResolver', () => {
    const skipped = [{ uuid: UUID, status: 'skipped', reason: 'the settlement has no lines' }];

    it('returns the recorded skip of a confirmed, not sent settlement', async () => {
        const { resolver } = resolverWith(skipped);
        await expect(
            resolver.outboxSkip(ctx, {
                uuid: UUID,
                status: 'confirmed',
                erpTransferStatus: 'not_sent',
            }),
        ).resolves.toEqual({ code: 'noLines', text: 'the settlement has no lines' });
    });

    it('returns a null code with the text for an unknown reason', async () => {
        const { resolver } = resolverWith([
            { uuid: UUID, status: 'skipped', reason: 'new reason' },
        ]);
        await expect(
            resolver.outboxSkip(ctx, {
                uuid: UUID,
                status: 'confirmed',
                erpTransferStatus: 'not_sent',
            }),
        ).resolves.toEqual({ code: null, text: 'new reason' });
    });

    it('is null when the latest outbox row is not a skip', async () => {
        const { resolver } = resolverWith([{ uuid: UUID, status: 'published', reason: 'old' }]);
        await expect(
            resolver.outboxSkip(ctx, {
                uuid: UUID,
                status: 'confirmed',
                erpTransferStatus: 'not_sent',
            }),
        ).resolves.toBeNull();
    });

    it.each([
        ['draft', 'not_sent'],
        ['confirmed', 'sent'],
    ])('does not read the outbox for %s / %s', async (status, erpTransferStatus) => {
        const { resolver, query } = resolverWith(skipped);
        await expect(
            resolver.outboxSkip(ctx, { uuid: UUID, status, erpTransferStatus }),
        ).resolves.toBeNull();
        expect(query).not.toHaveBeenCalled();
    });
});
