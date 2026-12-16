import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { PopularProductsService } from '../../popular-products.service';
import { StockScopedIdsService } from '../../stock-scoped-ids.service';

vi.mock('@mivend/plugin-reservation', () => ({
    StockLevelService: class {},
    andProductInStock: (query: { andWhere: (sql: string, p: unknown) => unknown }, ids: string[]) =>
        query.andWhere('IN_STOCK', { warehouseErpIds: ids }),
}));

const mockQb = {
    select: vi.fn(),
    where: vi.fn(),
    andWhere: vi.fn(),
    orderBy: vi.fn(),
    limit: vi.fn(),
    getRawMany: vi.fn(),
};
const mockRepo = { createQueryBuilder: vi.fn(() => mockQb) };
const mockConnection = { getRepository: vi.fn(() => mockRepo) };
const mockCtx = { channelId: 4 } as unknown as RequestContext;

const viewerWarehouses = vi.fn();
const candidates = vi.fn();

describe('PopularProductsService', () => {
    let service: PopularProductsService;

    beforeEach(() => {
        vi.clearAllMocks();
        for (const fn of [
            mockQb.select,
            mockQb.where,
            mockQb.andWhere,
            mockQb.orderBy,
            mockQb.limit,
        ]) {
            fn.mockReturnValue(mockQb);
        }
        mockRepo.createQueryBuilder.mockReturnValue(mockQb);
        mockQb.getRawMany.mockResolvedValue([]);
        viewerWarehouses.mockResolvedValue(['wh-1']);
        candidates.mockResolvedValue([5, 2]);
        service = new PopularProductsService(
            mockConnection as unknown as TransactionalConnection,
            { candidates } as never,
            new StockScopedIdsService({
                getViewerWarehouseErpIds: viewerWarehouses,
            } as never),
        );
    });

    it('returns ranked ids that are in stock, as strings', async () => {
        mockQb.getRawMany.mockResolvedValueOnce([{ productId: 5 }, { productId: 2 }]);
        expect(await service.getPopularProductIds(mockCtx)).toEqual(['5', '2']);
        expect(mockQb.where).toHaveBeenCalledWith('product.id = ANY(:ranked)', { ranked: [5, 2] });
    });

    it('defaults to 12 and caps take at 50', async () => {
        await service.getPopularProductIds(mockCtx);
        await service.getPopularProductIds(mockCtx, 500);
        await service.getPopularProductIds(mockCtx, 5);
        expect(mockQb.limit.mock.calls.map(call => call[0])).toEqual([36, 150, 15]);
    });

    it('restricts the final list to the request channel and viewer warehouses', async () => {
        await service.getPopularProductIds(mockCtx);
        expect(mockQb.andWhere).toHaveBeenCalledWith('IN_STOCK', { warehouseErpIds: ['wh-1'] });
        expect(mockQb.andWhere).toHaveBeenCalledWith(
            expect.stringContaining('product_channels_channel'),
            { channelId: 4 },
        );
    });

    it('returns nothing without a final query when nothing is ranked', async () => {
        candidates.mockResolvedValue([]);
        expect(await service.getPopularProductIds(mockCtx)).toEqual([]);
        expect(mockRepo.createQueryBuilder).not.toHaveBeenCalled();
    });

    it('returns nothing when the viewer has no warehouses', async () => {
        viewerWarehouses.mockResolvedValue([]);
        expect(await service.getPopularProductIds(mockCtx)).toEqual([]);
        expect(mockQb.getRawMany).not.toHaveBeenCalled();
    });
});
