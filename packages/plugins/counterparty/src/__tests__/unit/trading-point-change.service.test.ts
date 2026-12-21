import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RequestContext, TransactionalConnection } from '@vendure/core';

import { TradingPointChangeService } from '../../trading-point-change.service';

const changeRepo = { createQueryBuilder: vi.fn() };
const connection = { getRepository: vi.fn(() => changeRepo) };
const visibleErpIdsSql = vi.fn();
const ctx = { activeUserId: 'u9' } as unknown as RequestContext;

describe('TradingPointChangeService', () => {
    let service: TradingPointChangeService;

    beforeEach(() => {
        vi.clearAllMocks();
        service = new TradingPointChangeService(
            connection as unknown as TransactionalConnection,
            { visibleErpIdsSql } as never,
        );
    });

    it('lists pending changes filtered by the caller scope inside the query', async () => {
        const qb = {
            where: vi.fn().mockReturnThis(),
            andWhere: vi.fn().mockReturnThis(),
            orderBy: vi.fn().mockReturnThis(),
            take: vi.fn().mockReturnThis(),
            getMany: vi.fn().mockResolvedValue([{ id: '1' }]),
        };
        changeRepo.createQueryBuilder.mockReturnValue(qb);
        visibleErpIdsSql.mockResolvedValue({ sql: 'SELECT 1', params: { p: 1 } });

        const rows = await service.listPending(ctx);

        expect(rows).toEqual([{ id: '1' }]);
        expect(qb.andWhere.mock.calls[0][0]).toContain('SELECT 1');
        expect(qb.andWhere.mock.calls[0][1]).toEqual({ p: 1 });
    });

    it('lists every pending change for an unrestricted scope', async () => {
        const qb = {
            where: vi.fn().mockReturnThis(),
            andWhere: vi.fn().mockReturnThis(),
            orderBy: vi.fn().mockReturnThis(),
            take: vi.fn().mockReturnThis(),
            getMany: vi.fn().mockResolvedValue([]),
        };
        changeRepo.createQueryBuilder.mockReturnValue(qb);
        visibleErpIdsSql.mockResolvedValue(null);

        await service.listPending(ctx);

        expect(qb.andWhere).not.toHaveBeenCalled();
    });
});
