import { describe, it, expect, vi, beforeEach } from 'vitest';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { QueryTooLargeError } from 'shared';
import { DiscountRuleService } from '../../discount-rule.service';
import type { DiscountRegistryService } from '../../discount-registry.service';
import { PriceTraceCollector } from '../../price-trace';

const mockRepo = {
    findOne: vi.fn(),
    find: vi.fn(),
    create: vi.fn(),
    save: vi.fn(),
    createQueryBuilder: vi.fn(),
};

const mockQb = {
    insert: vi.fn(),
    into: vi.fn(),
    values: vi.fn(),
    orUpdate: vi.fn(),
    execute: vi.fn(),
    where: vi.fn(),
    andWhere: vi.fn(),
    orderBy: vi.fn(),
    addOrderBy: vi.fn(),
    skip: vi.fn(),
    take: vi.fn(),
    getMany: vi.fn(),
    getManyAndCount: vi.fn(),
};
mockQb.insert.mockReturnValue(mockQb);
mockQb.into.mockReturnValue(mockQb);
mockQb.values.mockReturnValue(mockQb);
mockQb.orUpdate.mockReturnValue(mockQb);
mockQb.where.mockReturnValue(mockQb);
mockQb.andWhere.mockReturnValue(mockQb);
mockQb.orderBy.mockReturnValue(mockQb);
mockQb.addOrderBy.mockReturnValue(mockQb);
mockQb.skip.mockReturnValue(mockQb);
mockQb.take.mockReturnValue(mockQb);

const mockConnection = {
    getRepository: vi.fn(() => mockRepo),
};

const mockCtx = {} as unknown as RequestContext;

const now = new Date('2026-07-15T00:00:00.000Z');

function rule(overrides: Partial<Record<string, unknown>> = {}): Record<string, unknown> {
    return {
        priceTypeCode: 'WHOLESALE',
        facetCode: 'brand',
        facetValueCode: 'lukoil',
        percent: 10,
        validFrom: new Date('2026-07-01T00:00:00.000Z'),
        validTo: new Date('2026-07-31T00:00:00.000Z'),
        minWeightKg: null,
        minAmount: null,
        ...overrides,
    };
}

describe('DiscountRuleService', () => {
    let service: DiscountRuleService;
    let discountRegistryService: { upsertFromRule: ReturnType<typeof vi.fn> };

    beforeEach(() => {
        vi.clearAllMocks();
        mockRepo.createQueryBuilder.mockReturnValue(mockQb);
        // No grant metadata for the candidate rules unless a test overrides this — matches
        // prior behavior where DiscountGrant/counterparty scoping didn't exist yet.
        mockRepo.find.mockResolvedValue([]);
        discountRegistryService = { upsertFromRule: vi.fn(async () => undefined) };
        service = new DiscountRuleService(
            mockConnection as unknown as TransactionalConnection,
            discountRegistryService as unknown as DiscountRegistryService,
        );
    });

    describe('upsert', () => {
        it('creates new record when none exists for erpId', async () => {
            mockRepo.findOne.mockResolvedValue(null);
            const input = rule({ erpId: 'erp-1' });
            mockRepo.create.mockReturnValue(input);
            mockRepo.save.mockResolvedValue(input);

            await service.upsert(mockCtx, input as never);

            expect(mockRepo.create).toHaveBeenCalledWith(input);
            expect(mockRepo.save).toHaveBeenCalledWith(input);
        });

        it('updates existing record matched by erpId', async () => {
            const existing = rule({ erpId: 'erp-1', percent: 5 });
            mockRepo.findOne.mockResolvedValue(existing);
            mockRepo.save.mockResolvedValue(existing);

            await service.upsert(mockCtx, rule({ erpId: 'erp-1', percent: 15 }) as never);

            expect(existing.percent).toBe(15);
            expect(mockRepo.create).not.toHaveBeenCalled();
        });

        it('syncs the registry for an ERP-origin rule', async () => {
            const input = rule({ erpId: 'erp-1' });
            mockRepo.findOne.mockResolvedValue(null);
            mockRepo.create.mockReturnValue(input);
            mockRepo.save.mockResolvedValue(input);

            await service.upsert(mockCtx, input as never);

            expect(discountRegistryService.upsertFromRule).toHaveBeenCalledWith(mockCtx, input);
        });

        it('does not sync the registry for a portal-origin rule (already synced by DiscountGrantService)', async () => {
            const input = rule({ erpId: 'portal-42' });
            mockRepo.findOne.mockResolvedValue(null);
            mockRepo.create.mockReturnValue(input);
            mockRepo.save.mockResolvedValue(input);

            await service.upsert(mockCtx, input as never);

            expect(discountRegistryService.upsertFromRule).not.toHaveBeenCalled();
        });
    });

    describe('bulkUpsert', () => {
        it('returns 0 and skips DB for empty array', async () => {
            const result = await service.bulkUpsert(mockCtx, []);
            expect(result).toBe(0);
            expect(mockRepo.createQueryBuilder).not.toHaveBeenCalled();
        });

        it('syncs the registry for every ERP-origin rule in the batch, skipping portal-origin ones', async () => {
            const savedRules = [rule({ erpId: 'erp-1' }), rule({ erpId: 'erp-2' })];
            mockRepo.find.mockResolvedValue(savedRules);

            await service.bulkUpsert(mockCtx, [
                rule({ erpId: 'erp-1' }) as never,
                rule({ erpId: 'erp-2' }) as never,
                rule({ erpId: 'portal-1' }) as never,
            ]);

            expect(mockRepo.find).toHaveBeenCalledWith({
                where: { erpId: expect.anything() },
            });
            expect(discountRegistryService.upsertFromRule).toHaveBeenCalledTimes(2);
        });
    });

    describe('getBestPercent', () => {
        it('returns null when no rules match', async () => {
            mockQb.getMany.mockResolvedValue([]);

            const result = await service.getBestPercent(
                mockCtx,
                'WHOLESALE',
                [{ facetCode: 'brand', valueCode: 'castrol' }],
                now,
            );

            expect(result).toBeNull();
        });

        it('traces the rule that was not reached (82 of 100 kg) and the one that applies, changing nothing in the result', async () => {
            mockQb.getMany.mockResolvedValue([
                rule({ erpId: 'flat', percent: 5 }),
                rule({ erpId: 'tier', percent: 12, minWeightKg: 100 }),
            ]);
            const trace = new PriceTraceCollector();

            const result = await service.getBestPercent(
                mockCtx,
                'WHOLESALE',
                [{ facetCode: 'brand', valueCode: 'lukoil' }],
                now,
                new Map([['brand:lukoil', 82]]),
                new Map(),
                null,
                undefined,
                trace,
            );

            expect(result).toBe(5);
            expect(
                trace.candidates.map(c => [c.ruleId, c.applicable, c.reason, c.have, c.need]),
            ).toEqual([
                ['tier', false, 'threshold-not-reached', 82, 100],
                ['flat', true, '', undefined, undefined],
            ]);
        });

        it('traces a grant rule outside the grant scope as dropped', async () => {
            mockQb.getMany.mockResolvedValue([rule({ id: 7, erpId: 'portal-1', percent: 9 })]);
            mockRepo.find.mockResolvedValue([
                { discountRuleId: '7', scopeType: 'selected', counterparties: [{ id: 2 }] },
            ]);
            const trace = new PriceTraceCollector();

            const result = await service.getBestPercent(
                mockCtx,
                'WHOLESALE',
                [{ facetCode: 'brand', valueCode: 'lukoil' }],
                now,
                new Map(),
                new Map(),
                '1',
                undefined,
                trace,
            );

            expect(result).toBeNull();
            expect(trace.candidates).toMatchObject([
                { kind: 'grant', ruleId: 'portal-1', applicable: false, reason: 'grant-scope' },
            ]);
        });

        it('returns the percent of a single matching facet rule', async () => {
            mockQb.getMany.mockResolvedValue([rule({ percent: 10 })]);

            const result = await service.getBestPercent(
                mockCtx,
                'WHOLESALE',
                [{ facetCode: 'brand', valueCode: 'lukoil' }],
                now,
            );

            expect(result).toBe(10);
        });

        it('falls back to a global rule (null facet) when no facet rule matches', async () => {
            mockQb.getMany.mockResolvedValue([
                rule({ facetCode: null, facetValueCode: null, percent: 5 }),
            ]);

            const result = await service.getBestPercent(
                mockCtx,
                'WHOLESALE',
                [{ facetCode: 'brand', valueCode: 'castrol' }],
                now,
            );

            expect(result).toBe(5);
        });

        it('picks the highest percent when multiple rules match', async () => {
            mockQb.getMany.mockResolvedValue([
                rule({ facetCode: 'brand', facetValueCode: 'lukoil', percent: 10 }),
                rule({ facetCode: 'category', facetValueCode: 'oil', percent: 20 }),
            ]);

            const result = await service.getBestPercent(
                mockCtx,
                'WHOLESALE',
                [
                    { facetCode: 'brand', valueCode: 'lukoil' },
                    { facetCode: 'category', valueCode: 'oil' },
                ],
                now,
            );

            expect(result).toBe(20);
        });

        it('ignores a rule that does not match the variant facet values', async () => {
            mockQb.getMany.mockResolvedValue([rule({ facetValueCode: 'castrol' })]);

            const result = await service.getBestPercent(
                mockCtx,
                'WHOLESALE',
                [{ facetCode: 'brand', valueCode: 'lukoil' }],
                now,
            );

            expect(result).toBeNull();
        });

        it('filters by priceTypeCode and validity window at the query level', async () => {
            mockQb.getMany.mockResolvedValue([]);

            await service.getBestPercent(mockCtx, 'WHOLESALE', [], now);

            expect(mockQb.where).toHaveBeenCalledWith(
                '(dr.priceTypeCode = :priceTypeCode OR dr.benefitType IN (:...priced))',
                {
                    priceTypeCode: 'WHOLESALE',
                    priced: ['final-discount', 'fixed-price', 'gift', 'bundle'],
                },
            );
            expect(mockQb.andWhere).toHaveBeenCalledWith(
                'dr.validFrom <= :now AND dr.validTo >= :now AND dr.frozenAt IS NULL',
                { now },
            );
        });

        it('excludes a weight-tiered rule when the threshold is not reached', async () => {
            mockQb.getMany.mockResolvedValue([rule({ percent: 15, minWeightKg: 500 })]);
            const weightByFacet = new Map([['brand:lukoil', 300]]);

            const result = await service.getBestPercent(
                mockCtx,
                'WHOLESALE',
                [{ facetCode: 'brand', valueCode: 'lukoil' }],
                now,
                weightByFacet,
            );

            expect(result).toBeNull();
        });

        it('includes a weight-tiered rule once the threshold is reached', async () => {
            mockQb.getMany.mockResolvedValue([rule({ percent: 15, minWeightKg: 500 })]);
            const weightByFacet = new Map([['brand:lukoil', 500]]);

            const result = await service.getBestPercent(
                mockCtx,
                'WHOLESALE',
                [{ facetCode: 'brand', valueCode: 'lukoil' }],
                now,
                weightByFacet,
            );

            expect(result).toBe(15);
        });

        it('picks the highest reached rung of a ladder', async () => {
            mockQb.getMany.mockResolvedValue([
                rule({ percent: 15, minWeightKg: 500 }),
                rule({ percent: 18, minWeightKg: 800 }),
                rule({ percent: 20, minWeightKg: 1000 }),
            ]);
            const weightByFacet = new Map([['brand:lukoil', 850]]);

            const result = await service.getBestPercent(
                mockCtx,
                'WHOLESALE',
                [{ facetCode: 'brand', valueCode: 'lukoil' }],
                now,
                weightByFacet,
            );

            expect(result).toBe(18);
        });

        it('picks the higher of a flat rule and a reached weight tier', async () => {
            mockQb.getMany.mockResolvedValue([
                rule({ percent: 10, minWeightKg: null }),
                rule({ percent: 20, minWeightKg: 1000 }),
            ]);
            const weightByFacet = new Map([['brand:lukoil', 1200]]);

            const result = await service.getBestPercent(
                mockCtx,
                'WHOLESALE',
                [{ facetCode: 'brand', valueCode: 'lukoil' }],
                now,
                weightByFacet,
            );

            expect(result).toBe(20);
        });

        it('a flat rule still wins when no weight tier is reached', async () => {
            mockQb.getMany.mockResolvedValue([
                rule({ percent: 10, minWeightKg: null }),
                rule({ percent: 20, minWeightKg: 1000 }),
            ]);
            const weightByFacet = new Map([['brand:lukoil', 200]]);

            const result = await service.getBestPercent(
                mockCtx,
                'WHOLESALE',
                [{ facetCode: 'brand', valueCode: 'lukoil' }],
                now,
                weightByFacet,
            );

            expect(result).toBe(10);
        });

        it('defaults weightByFacet to empty (catalog display) — tiered rules never match', async () => {
            mockQb.getMany.mockResolvedValue([rule({ percent: 20, minWeightKg: 500 })]);

            const result = await service.getBestPercent(
                mockCtx,
                'WHOLESALE',
                [{ facetCode: 'brand', valueCode: 'lukoil' }],
                now,
            );

            expect(result).toBeNull();
        });

        it('excludes an amount-tiered rule when the spend threshold is not reached', async () => {
            mockQb.getMany.mockResolvedValue([
                rule({ percent: 15, minWeightKg: null, minAmount: 5000000 }),
            ]);
            const amountByFacet = new Map([['brand:lukoil', 3000000]]);

            const result = await service.getBestPercent(
                mockCtx,
                'WHOLESALE',
                [{ facetCode: 'brand', valueCode: 'lukoil' }],
                now,
                new Map(),
                amountByFacet,
            );

            expect(result).toBeNull();
        });

        it('includes an amount-tiered rule once the spend threshold is reached', async () => {
            mockQb.getMany.mockResolvedValue([
                rule({ percent: 15, minWeightKg: null, minAmount: 5000000 }),
            ]);
            const amountByFacet = new Map([['brand:lukoil', 5000000]]);

            const result = await service.getBestPercent(
                mockCtx,
                'WHOLESALE',
                [{ facetCode: 'brand', valueCode: 'lukoil' }],
                now,
                new Map(),
                amountByFacet,
            );

            expect(result).toBe(15);
        });

        it('picks the higher of a reached weight tier and a reached amount tier', async () => {
            mockQb.getMany.mockResolvedValue([
                rule({ percent: 15, minWeightKg: 500 }),
                rule({ percent: 22, minWeightKg: null, minAmount: 5000000 }),
            ]);
            const weightByFacet = new Map([['brand:lukoil', 600]]);
            const amountByFacet = new Map([['brand:lukoil', 6000000]]);

            const result = await service.getBestPercent(
                mockCtx,
                'WHOLESALE',
                [{ facetCode: 'brand', valueCode: 'lukoil' }],
                now,
                weightByFacet,
                amountByFacet,
            );

            expect(result).toBe(22);
        });

        describe('grant scope', () => {
            it('excludes a customer-scoped grant rule when counterpartyId does not match', async () => {
                mockQb.getMany.mockResolvedValue([rule({ id: 9, percent: 99 })]);
                mockRepo.find.mockResolvedValue([
                    {
                        discountRuleId: '9',
                        scopeType: 'customer',
                        counterparties: [{ id: '3' }],
                    },
                ]);

                const result = await service.getBestPercent(
                    mockCtx,
                    'WHOLESALE',
                    [{ facetCode: 'brand', valueCode: 'lukoil' }],
                    now,
                    new Map(),
                    new Map(),
                    '2',
                );

                expect(result).toBeNull();
            });

            it('includes a customer-scoped grant rule when counterpartyId matches', async () => {
                mockQb.getMany.mockResolvedValue([rule({ id: 9, percent: 99 })]);
                mockRepo.find.mockResolvedValue([
                    {
                        discountRuleId: '9',
                        scopeType: 'customer',
                        counterparties: [{ id: '2' }],
                    },
                ]);

                const result = await service.getBestPercent(
                    mockCtx,
                    'WHOLESALE',
                    [{ facetCode: 'brand', valueCode: 'lukoil' }],
                    now,
                    new Map(),
                    new Map(),
                    '2',
                );

                expect(result).toBe(99);
            });

            it('excludes a customer-scoped grant rule when counterpartyId is unknown (null)', async () => {
                mockQb.getMany.mockResolvedValue([rule({ id: 9, percent: 99 })]);
                mockRepo.find.mockResolvedValue([
                    {
                        discountRuleId: '9',
                        scopeType: 'customer',
                        counterparties: [{ id: '2' }],
                    },
                ]);

                const result = await service.getBestPercent(
                    mockCtx,
                    'WHOLESALE',
                    [{ facetCode: 'brand', valueCode: 'lukoil' }],
                    now,
                );

                expect(result).toBeNull();
            });

            it('includes a scopeType "all" grant rule regardless of counterpartyId', async () => {
                mockQb.getMany.mockResolvedValue([rule({ id: 9, percent: 12 })]);
                mockRepo.find.mockResolvedValue([
                    { discountRuleId: '9', scopeType: 'all', counterparties: [] },
                ]);

                const result = await service.getBestPercent(
                    mockCtx,
                    'WHOLESALE',
                    [{ facetCode: 'brand', valueCode: 'lukoil' }],
                    now,
                    new Map(),
                    new Map(),
                    '999',
                );

                expect(result).toBe(12);
            });

            it('a rule with no associated grant stays global (plain ERP-sourced rule)', async () => {
                mockQb.getMany.mockResolvedValue([rule({ id: 9, percent: 10 })]);
                mockRepo.find.mockResolvedValue([]);

                const result = await service.getBestPercent(
                    mockCtx,
                    'WHOLESALE',
                    [{ facetCode: 'brand', valueCode: 'lukoil' }],
                    now,
                    new Map(),
                    new Map(),
                    'some-unrelated-counterparty',
                );

                expect(result).toBe(10);
            });
        });
    });

    describe('getTiers', () => {
        it('returns an empty array when no rules match the facet', async () => {
            mockQb.getMany.mockResolvedValue([]);

            const result = await service.getTiers(
                mockCtx,
                'WHOLESALE',
                [{ facetCode: 'brand', valueCode: 'castrol' }],
                now,
                null,
            );

            expect(result).toEqual([]);
        });

        it('excludes flat rules (no threshold) — those surface via compareAtPrice, not the badge', async () => {
            mockQb.getMany.mockResolvedValue([
                rule({ percent: 10, minWeightKg: null, minAmount: null }),
            ]);

            const result = await service.getTiers(
                mockCtx,
                'WHOLESALE',
                [{ facetCode: 'brand', valueCode: 'lukoil' }],
                now,
                null,
            );

            expect(result).toEqual([]);
        });

        it('returns ladder rungs sorted ascending by threshold', async () => {
            mockQb.getMany.mockResolvedValue([
                rule({ percent: 20, minWeightKg: 1000 }),
                rule({ percent: 15, minWeightKg: 500 }),
                rule({ percent: 18, minWeightKg: 800 }),
            ]);

            const result = await service.getTiers(
                mockCtx,
                'WHOLESALE',
                [{ facetCode: 'brand', valueCode: 'lukoil' }],
                now,
                null,
            );

            expect(result.map(t => t.percent)).toEqual([15, 18, 20]);
            expect(result.map(t => t.minWeightKg)).toEqual([500, 800, 1000]);
        });

        it('ignores tiers for a facet the variant does not match', async () => {
            mockQb.getMany.mockResolvedValue([
                rule({
                    facetCode: 'brand',
                    facetValueCode: 'castrol',
                    percent: 15,
                    minAmount: 200000,
                }),
            ]);

            const result = await service.getTiers(
                mockCtx,
                'WHOLESALE',
                [{ facetCode: 'brand', valueCode: 'lukoil' }],
                now,
                null,
            );

            expect(result).toEqual([]);
        });
    });

    describe('findByPriceType', () => {
        it('filters by priceTypeCode and pages with skip and take', async () => {
            mockQb.getManyAndCount.mockResolvedValue([[], 0]);
            await service.findByPriceType(mockCtx, 'WHOLESALE', 50, undefined, 100);
            expect(mockQb.andWhere).toHaveBeenCalledWith('dr.priceTypeCode = :priceTypeCode', {
                priceTypeCode: 'WHOLESALE',
            });
            expect(mockQb.skip).toHaveBeenCalledWith(100);
            expect(mockQb.take).toHaveBeenCalledWith(50);
        });

        it('returns items and total, excluding promo rules, 50 per page by default', async () => {
            mockQb.getManyAndCount.mockResolvedValue([[{ id: 1 }], 7]);
            const result = await service.findByPriceType(mockCtx);
            expect(result).toEqual({ items: [{ id: 1 }], totalItems: 7 });
            expect(mockQb.where).toHaveBeenCalledWith('dr.triggerProductErpId IS NULL');
            expect(mockQb.take).toHaveBeenCalledWith(50);
        });
    });
});

describe('DiscountRuleService active rules read', () => {
    interface Limits {
        batchSize: number;
        ceiling: number;
    }
    type ActiveRules = (
        ctx: RequestContext,
        priceTypeCode: string,
        now: Date,
        memo: undefined,
        limits: Limits,
    ) => Promise<Array<{ id: number }>>;
    const table = Array.from({ length: 7 }, (_, i) => ({ id: i + 1 }));
    const read = (limits: Limits): Promise<Array<{ id: number }>> => {
        vi.clearAllMocks();
        mockRepo.createQueryBuilder.mockReturnValue(mockQb);
        mockQb.getMany.mockImplementation(async () => {
            const lastId = mockQb.andWhere.mock.calls.at(-1)?.[1].lastId as number;
            const take = mockQb.take.mock.calls.at(-1)?.[0] as number;
            return table.filter(r => r.id > lastId).slice(0, take);
        });
        const service = new DiscountRuleService(
            mockConnection as unknown as TransactionalConnection,
            {} as unknown as DiscountRegistryService,
        );
        const activeRules = (service as unknown as { activeRules: ActiveRules }).activeRules;
        return activeRules.call(service, mockCtx, 'WHOLESALE', now, undefined, limits);
    };

    it('returns the same rules over several batches as one batch would', async () => {
        expect(await read({ batchSize: 3, ceiling: 100 })).toEqual(table);
        expect(mockQb.getMany).toHaveBeenCalledTimes(3);
    });

    it('fails with QueryTooLargeError over the ceiling instead of truncating', async () => {
        await expect(read({ batchSize: 3, ceiling: 6 })).rejects.toBeInstanceOf(QueryTooLargeError);
    });
});
