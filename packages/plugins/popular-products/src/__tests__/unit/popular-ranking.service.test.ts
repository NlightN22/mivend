import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { PopularRankingService, RANKING_TTL_MS } from '../../popular-ranking.service';

const rankQb = {
    innerJoin: vi.fn(),
    where: vi.fn(),
    andWhere: vi.fn(),
    select: vi.fn(),
    addSelect: vi.fn(),
    groupBy: vi.fn(),
    orderBy: vi.fn(),
    addOrderBy: vi.fn(),
    limit: vi.fn(),
    getRawMany: vi.fn(),
};
const storeQb = {
    insert: vi.fn(),
    into: vi.fn(),
    values: vi.fn(),
    orUpdate: vi.fn(),
    execute: vi.fn(),
};
const findOne = vi.fn();
const repo = { findOne, createQueryBuilder: vi.fn() };
const connection = { getRepository: vi.fn(() => repo) };
const ctx = { channelId: 4 } as unknown as RequestContext;

const stored = (
    ageMs: number,
    productIds: number[],
): { productIds: number[]; computedAt: Date } => ({
    productIds,
    computedAt: new Date(Date.now() - ageMs),
});

describe('PopularRankingService', () => {
    let service: PopularRankingService;

    beforeEach(() => {
        vi.clearAllMocks();
        for (const qb of [rankQb, storeQb]) {
            for (const [name, fn] of Object.entries(qb)) {
                if (name !== 'getRawMany' && name !== 'execute') fn.mockReturnValue(qb);
            }
        }
        repo.createQueryBuilder.mockImplementation(() => rankQb);
        storeQb.execute.mockResolvedValue(undefined);
        rankQb.getRawMany.mockResolvedValue([{ productId: 7 }, { productId: 3 }]);
        service = new PopularRankingService(connection as unknown as TransactionalConnection);
    });

    const useStore = (): void => {
        repo.createQueryBuilder.mockImplementation(((alias?: string) =>
            alias ? rankQb : storeQb) as never);
    };

    it('ranking excludes AddingItems and Cancelled orders, disabled and deleted products, other channels', async () => {
        useStore();
        findOne.mockResolvedValue(null);
        await service.candidates(ctx);
        expect(rankQb.where).toHaveBeenCalledWith('order.state NOT IN (:...excluded)', {
            excluded: ['AddingItems', 'Cancelled'],
        });
        expect(rankQb.andWhere).toHaveBeenCalledWith('product.deletedAt IS NULL');
        expect(rankQb.andWhere).toHaveBeenCalledWith('product.enabled = true');
        expect(rankQb.andWhere).toHaveBeenCalledWith(
            expect.stringContaining('product_channels_channel'),
            { channelId: 4 },
        );
        expect(rankQb.limit).toHaveBeenCalledWith(2000);
    });

    it('computes and stores the ranking when none is stored', async () => {
        useStore();
        findOne.mockResolvedValue(null);
        expect(await service.candidates(ctx)).toEqual([7, 3]);
        expect(storeQb.values).toHaveBeenCalledWith(
            expect.objectContaining({ channelId: 4, productIds: [7, 3] }),
        );
        expect(storeQb.orUpdate).toHaveBeenCalledWith(
            ['productIds', 'computedAt', 'updatedAt'],
            ['channelId'],
        );
    });

    it('serves a fresh stored ranking without any aggregate', async () => {
        findOne.mockResolvedValue(stored(1000, [1, 2]));
        expect(await service.candidates(ctx)).toEqual([1, 2]);
        expect(repo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('takes the freshness from the options: a short one refreshes what the default keeps', async () => {
        useStore();
        const short = new PopularRankingService(connection as unknown as TransactionalConnection, {
            rankingTtlMs: 500,
        });
        findOne.mockResolvedValue(stored(1000, [1, 2]));
        expect(await short.candidates(ctx)).toEqual([1, 2]);
        await vi.waitFor(() => expect(storeQb.execute).toHaveBeenCalledTimes(1));
    });

    it('serves an expired ranking at once and refreshes it behind the response', async () => {
        useStore();
        findOne.mockResolvedValue(stored(RANKING_TTL_MS + 1, [1, 2]));
        expect(await service.candidates(ctx)).toEqual([1, 2]);
        await vi.waitFor(() => expect(storeQb.execute).toHaveBeenCalledTimes(1));
        expect(storeQb.values).toHaveBeenCalledWith(
            expect.objectContaining({ productIds: [7, 3] }),
        );
    });

    it('runs one aggregate for concurrent requests on the same channel', async () => {
        useStore();
        findOne.mockResolvedValue(null);
        const results = await Promise.all([service.candidates(ctx), service.candidates(ctx)]);
        expect(results).toEqual([
            [7, 3],
            [7, 3],
        ]);
        expect(rankQb.getRawMany).toHaveBeenCalledTimes(1);
    });

    it('keeps serving the stored ranking and retries when a refresh fails', async () => {
        useStore();
        findOne.mockResolvedValue(stored(RANKING_TTL_MS + 1, [1, 2]));
        rankQb.getRawMany.mockRejectedValueOnce(new Error('db down'));
        expect(await service.candidates(ctx)).toEqual([1, 2]);
        await vi.waitFor(() => expect(rankQb.getRawMany).toHaveBeenCalledTimes(1));
        await vi.waitFor(async () => {
            await service.candidates(ctx);
            expect(rankQb.getRawMany).toHaveBeenCalledTimes(2);
        });
    });

    it('does not store anything when the first aggregate fails', async () => {
        useStore();
        findOne.mockResolvedValue(null);
        rankQb.getRawMany.mockRejectedValueOnce(new Error('db down'));
        await expect(service.candidates(ctx)).rejects.toThrow('db down');
        expect(storeQb.execute).not.toHaveBeenCalled();
    });
});
