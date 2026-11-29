import { describe, expect, it, vi } from 'vitest';
import type { RequestContext, TransactionalConnection } from '@vendure/core';

import { TradingPointSuggestService } from '../../trading-point-suggest.service';

function build(visible: { sql: string; params: Record<string, unknown> } | null) {
    const qb = {
        andWhere: vi.fn().mockReturnThis(),
        select: vi.fn().mockReturnThis(),
        orderBy: vi.fn().mockReturnThis(),
        addOrderBy: vi.fn().mockReturnThis(),
        addSelect: vi.fn().mockReturnThis(),
        limit: vi.fn().mockReturnThis(),
        getRawMany: vi.fn().mockResolvedValue([{ id: '7', value: 'Central Store' }]),
    };
    const connection = {
        getRepository: () => ({ createQueryBuilder: () => qb }),
    } as unknown as TransactionalConnection;
    const service = new TradingPointSuggestService(connection, {
        visibleIdsSql: async () => visible,
    } as never);
    return { qb, service };
}

const ctx = {} as RequestContext;

describe('TradingPointSuggestService', () => {
    it('maps rows to id and name and clamps the limit', async () => {
        const { qb, service } = build(null);
        expect(await service.suggest(ctx, '', 500)).toEqual([{ id: '7', name: 'Central Store' }]);
        expect(qb.limit).toHaveBeenCalledWith(20);
    });

    it('appends the customer so points with one name can be told apart', async () => {
        const { qb, service } = build(null);
        qb.getRawMany.mockResolvedValue([
            { id: '7', value: 'Pickup point', customer: 'Customer A' },
            { id: '8', value: 'Pickup point', customer: null },
        ]);
        expect(await service.suggest(ctx, '')).toEqual([
            { id: '7', name: 'Pickup point · Customer A' },
            { id: '8', name: 'Pickup point' },
        ]);
    });

    it('restricts to the visible counterparties unless the scope is all', async () => {
        const scoped = build({ sql: 'SELECT 1', params: { p: 1 } });
        await scoped.service.suggest(ctx, 'a');
        expect(scoped.qb.andWhere).toHaveBeenCalledWith(
            'CAST(tp."counterpartyId" AS text) IN (SELECT 1)',
            {
                p: 1,
            },
        );
        const open = build(null);
        await open.service.suggest(ctx, '');
        expect(open.qb.andWhere).not.toHaveBeenCalledWith(
            expect.stringContaining('counterpartyId'),
            expect.anything(),
        );
    });

    it('refuses a prefix over the cap', async () => {
        await expect(build(null).service.suggest(ctx, 'x'.repeat(65))).rejects.toThrow();
    });
});
