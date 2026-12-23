import { describe, it, expect, vi, beforeEach } from 'vitest';
import { Order, RequestContext, TransactionalConnection } from '@vendure/core';
import { PriceResolutionService } from '../../price-resolution.service';
import { TierProgressService } from '../../tier-progress.service';
import { LookupMemo } from '../../lookup-memo';
import type { PriceEntryService } from '../../price-entry.service';
import type { DiscountRuleService } from '../../discount-rule.service';
import { freeStock, stubQualifyingLines } from '../stock-stub';

interface FakeFacetValue {
    code: string;
    name: string;
    facet: { code: string };
    translations: { languageCode: string; name: string }[];
}

interface FakeVariant {
    id: string;
    facetValues: FakeFacetValue[];
    product?: { facetValues: FakeFacetValue[]; customFields?: { externalId?: string | null } };
    customFields: { unitWeightKg: number | null; unitRatioToBase: number };
}

const variantsById: Record<string, FakeVariant> = {};
const pricesByVariantId: Record<string, number> = {};

const mockVariantRepo = {
    findOne: vi.fn(
        async ({ where: { id } }: { where: { id: string } }) => variantsById[id] ?? null,
    ),
};

const mockConnection = {
    getRepository: vi.fn(() => mockVariantRepo),
} as unknown as TransactionalConnection;

const mockCtx = { languageCode: 'en' } as unknown as RequestContext;

function brandVariant(
    id: string,
    brandCode: string,
    weight: number | null,
    price = 1000,
    brandName = brandCode,
): FakeVariant {
    pricesByVariantId[id] = price;
    return {
        id,
        facetValues: [],
        product: {
            facetValues: [
                {
                    code: brandCode,
                    name: brandName,
                    facet: { code: 'brand' },
                    translations: [{ languageCode: 'en', name: brandName }],
                },
            ],
        },
        customFields: { unitWeightKg: weight, unitRatioToBase: 1 },
    };
}

describe('PriceResolutionService', () => {
    let priceEntryService: {
        getPriceTypeCodeForUser: ReturnType<typeof vi.fn>;
        getPriceTypeCodeForCustomer: ReturnType<typeof vi.fn>;
        getPriceTypeCodeById: ReturnType<typeof vi.fn>;
        getForVariant: ReturnType<typeof vi.fn>;
    };
    let discountRuleService: {
        getBestPercent: ReturnType<typeof vi.fn>;
        getTiers: ReturnType<typeof vi.fn>;
        getPriceBenefits: ReturnType<typeof vi.fn>;
    };
    let promoDiscountRuleService: { getBestPromoPercent: ReturnType<typeof vi.fn> };
    let counterpartyDiscountRuleService: { getBestPercent: ReturnType<typeof vi.fn> };
    let customerService: { findOneByUserId: ReturnType<typeof vi.fn> };
    let counterpartyService: { getForCustomer: ReturnType<typeof vi.fn> };
    let branchSettingsService: { resolveEffective: ReturnType<typeof vi.fn> };
    let commercialPolicies: { priceRules: ReturnType<typeof vi.fn> };
    let service: PriceResolutionService;
    let tierProgress: TierProgressService;

    beforeEach(() => {
        vi.clearAllMocks();
        for (const key of Object.keys(variantsById)) delete variantsById[key];
        for (const key of Object.keys(pricesByVariantId)) delete pricesByVariantId[key];

        priceEntryService = {
            getPriceTypeCodeForUser: vi.fn(async () => 'WHOLESALE'),
            getPriceTypeCodeForCustomer: vi.fn(async () => 'RETAIL'),
            getPriceTypeCodeById: vi.fn(async () => 'RETAIL'),
            getForVariant: vi.fn(
                async (_ctx, variantId: string) => pricesByVariantId[variantId] ?? 1000,
            ),
        };
        discountRuleService = {
            getBestPercent: vi.fn(async () => null),
            getTiers: vi.fn(async () => []),
            getPriceBenefits: vi.fn(async () => []),
        };
        promoDiscountRuleService = { getBestPromoPercent: vi.fn(async () => null) };
        counterpartyDiscountRuleService = { getBestPercent: vi.fn(async () => null) };
        customerService = { findOneByUserId: vi.fn(async () => null) };
        counterpartyService = { getForCustomer: vi.fn(async () => null) };
        // Default: no BranchSettings configured anywhere (genuine empty-bootstrap) — tests that
        // exercise the fallback path override this to return a real settings row.
        branchSettingsService = { resolveEffective: vi.fn(async () => null) };
        commercialPolicies = {
            priceRules: vi.fn(async () => ({ priority: null, cap: null })),
        };
        service = new PriceResolutionService(
            priceEntryService as unknown as PriceEntryService,
            discountRuleService as unknown as DiscountRuleService,
            mockConnection,
            customerService as unknown as import('@vendure/core').CustomerService,
            counterpartyService as unknown as import('@mivend/plugin-counterparty').CounterpartyService,
            branchSettingsService as unknown as import('@mivend/plugin-access-control').BranchSettingsService,
            promoDiscountRuleService as unknown as import('../../promo-discount-rule.service').PromoDiscountRuleService,
            counterpartyDiscountRuleService as unknown as import('../../discount-setup-rules.service').DiscountSetupRulesService,
            commercialPolicies as never,
            stubQualifyingLines(),
        );
        tierProgress = new TierProgressService(
            priceEntryService as unknown as PriceEntryService,
            discountRuleService as unknown as DiscountRuleService,
            service,
        );
    });

    it('passes empty weight/amount Maps and a null counterpartyId when no orderContext is given (catalog display, no active user)', async () => {
        variantsById.v1 = brandVariant('v1', 'lukoil', 100);

        await service.resolve(mockCtx, 'v1');

        expect(discountRuleService.getBestPercent).toHaveBeenCalledWith(
            mockCtx,
            'WHOLESALE',
            [{ facetCode: 'brand', valueCode: 'lukoil', name: 'lukoil' }],
            expect.any(Date),
            new Map(),
            new Map(),
            null,
            undefined,
            undefined,
        );
    });

    it('resolves counterpartyId from order.customerId and scopes the discount to it', async () => {
        variantsById.v1 = brandVariant('v1', 'lukoil', 100);
        counterpartyService.getForCustomer.mockResolvedValue({ id: '7' });
        const order = { customerId: 'cust-42', lines: [] } as unknown as Order;

        await service.resolve(mockCtx, 'v1', { order, quantity: 1 });

        expect(counterpartyService.getForCustomer).toHaveBeenCalledWith(mockCtx, 'cust-42');
        expect(discountRuleService.getBestPercent).toHaveBeenCalledWith(
            mockCtx,
            'RETAIL',
            expect.anything(),
            expect.any(Date),
            expect.anything(),
            expect.anything(),
            '7',
            undefined,
            undefined,
        );
    });

    it('orderRules:false keeps the order identity but skips tier, promo and counterparty rules (#196)', async () => {
        variantsById.v1 = brandVariant('v1', 'lukoil', 100);
        variantsById.v2 = brandVariant('v2', 'lukoil', 500);
        counterpartyService.getForCustomer.mockResolvedValue({ id: '7' });
        const order = {
            customerId: 'cust-42',
            lines: [{ productVariantId: 'v2', quantity: 5 }],
        } as unknown as Order;

        await service.resolve(mockCtx, 'v1', { order, quantity: 1 }, { orderRules: false });

        expect(counterpartyService.getForCustomer).toHaveBeenCalledWith(mockCtx, 'cust-42');
        expect(discountRuleService.getBestPercent).toHaveBeenCalledWith(
            mockCtx,
            'RETAIL',
            expect.any(Array),
            expect.any(Date),
            new Map(),
            new Map(),
            '7',
            undefined,
            undefined,
        );
        expect(promoDiscountRuleService.getBestPromoPercent).not.toHaveBeenCalled();
        expect(counterpartyDiscountRuleService.getBestPercent).toHaveBeenCalledWith(
            mockCtx,
            order,
            expect.anything(),
            expect.any(String),
            expect.anything(),
            new Map(),
            0,
            expect.any(Date),
            undefined,
            undefined,
        );
    });

    it('sums the pre-promotion line totals of the secured quantity for amount rules (#514)', async () => {
        variantsById.v1 = brandVariant('v1', 'lukoil', 100);
        const order = {
            customerId: 'cust-42',
            totalWithTax: 99,
            lines: [{ id: '1', productVariantId: 'v1', quantity: 4, linePriceWithTax: 4000 }],
        } as unknown as Order;
        freeStock.set('v1', 3);

        await service.resolve(mockCtx, 'v1', { order, quantity: 5, lineId: '1' });
        freeStock.clear();

        expect(counterpartyDiscountRuleService.getBestPercent).toHaveBeenCalledWith(
            mockCtx,
            order,
            null,
            expect.any(String),
            expect.any(String),
            expect.any(Map),
            3000,
            expect.any(Date),
            undefined,
            undefined,
        );
    });

    it('reads a sibling variant price and facets once for the whole order when a memo is shared (#196)', async () => {
        variantsById.v1 = brandVariant('v1', 'lukoil', 100);
        variantsById.v2 = brandVariant('v2', 'lukoil', 500);
        const order = {
            customerId: 'cust-42',
            lines: [
                { productVariantId: 'v1', quantity: 1 },
                { productVariantId: 'v2', quantity: 5 },
            ],
        } as unknown as Order;
        const memo = new LookupMemo();

        await service.resolve(mockCtx, 'v1', { order, quantity: 1 }, { memo });
        await service.resolve(mockCtx, 'v2', { order, quantity: 5 }, { memo });

        const priceReads = priceEntryService.getForVariant.mock.calls.filter(
            ([, id]) => id === 'v2',
        );
        expect(priceReads).toHaveLength(1);
        expect(counterpartyService.getForCustomer).toHaveBeenCalledTimes(1);
    });

    it('sums weight across this variant and other order lines sharing the facet', async () => {
        variantsById.v1 = brandVariant('v1', 'lukoil', 100);
        variantsById.v2 = brandVariant('v2', 'lukoil', 50);

        const order = {
            lines: [{ productVariantId: 'v2', quantity: 4 }],
        } as unknown as Order;

        await service.resolve(mockCtx, 'v1', { order, quantity: 3 });

        const weightByFacet = discountRuleService.getBestPercent.mock.calls[0][4] as Map<
            string,
            number
        >;
        // v1: 100kg * 3 + v2: 50kg * 4 = 500
        expect(weightByFacet.get('brand:lukoil')).toBe(500);
    });

    it('sums spend (basePrice * quantity) across this variant and other order lines sharing the facet', async () => {
        variantsById.v1 = brandVariant('v1', 'lukoil', 100, 2000);
        variantsById.v2 = brandVariant('v2', 'lukoil', 50, 3000);

        const order = {
            lines: [{ productVariantId: 'v2', quantity: 4 }],
        } as unknown as Order;

        await service.resolve(mockCtx, 'v1', { order, quantity: 3 });

        const amountByFacet = discountRuleService.getBestPercent.mock.calls[0][5] as Map<
            string,
            number
        >;
        // v1: 2000 * 3 + v2: 3000 * 4 = 18000
        expect(amountByFacet.get('brand:lukoil')).toBe(18000);
    });

    it('does not double-count this variant if it already has a line in the order (adjustOrderLine)', async () => {
        variantsById.v1 = brandVariant('v1', 'lukoil', 100);

        const order = {
            lines: [{ productVariantId: 'v1', quantity: 2 }],
        } as unknown as Order;

        await service.resolve(mockCtx, 'v1', { order, quantity: 5 });

        const weightByFacet = discountRuleService.getBestPercent.mock.calls[0][4] as Map<
            string,
            number
        >;
        expect(weightByFacet.get('brand:lukoil')).toBe(500);
    });

    it('returns null prices when the customer has no price type and no BranchSettings fallback exists (genuine empty bootstrap)', async () => {
        priceEntryService.getPriceTypeCodeForUser.mockResolvedValue(null);
        branchSettingsService.resolveEffective.mockResolvedValue(null);

        const result = await service.resolve(mockCtx, 'v1');

        expect(result).toEqual({ customerPrice: null, compareAtPrice: null });
        expect(discountRuleService.getBestPercent).not.toHaveBeenCalled();
    });

    describe('issue #70 — fallback default price', () => {
        it('falls back to the branch default price type when the caller has no resolvable price type (guest/no CustomerPriceType)', async () => {
            variantsById.v1 = brandVariant('v1', 'lukoil', 100, 500);
            priceEntryService.getPriceTypeCodeForUser.mockResolvedValue(null);
            branchSettingsService.resolveEffective.mockResolvedValue({
                branchId: 'branch-central',
                defaultPriceTypeId: 'pt-retail-id',
            });
            priceEntryService.getPriceTypeCodeById.mockResolvedValue('RETAIL');

            const result = await service.resolve(mockCtx, 'v1');

            expect(priceEntryService.getPriceTypeCodeById).toHaveBeenCalledWith(
                mockCtx,
                'pt-retail-id',
            );
            expect(priceEntryService.getForVariant).toHaveBeenLastCalledWith(
                mockCtx,
                'v1',
                'RETAIL',
            );
            expect(result).toEqual({ customerPrice: 500, compareAtPrice: null });
        });

        it('scopes the fallback discount lookup to no counterparty (general discounts only), even when the caller does resolve to a counterparty but not a price', async () => {
            variantsById.v1 = brandVariant('v1', 'lukoil', 100);
            priceEntryService.getPriceTypeCodeForUser.mockResolvedValue(null);
            counterpartyService.getForCustomer.mockResolvedValue({
                id: '7',
                branchId: 'branch-central',
            });
            customerService.findOneByUserId.mockResolvedValue({ id: 'cust-1' });
            (mockCtx as unknown as { activeUserId: string }).activeUserId = 'user-1';
            branchSettingsService.resolveEffective.mockResolvedValue({
                branchId: 'branch-central',
                defaultPriceTypeId: 'pt-retail-id',
            });
            priceEntryService.getPriceTypeCodeById.mockResolvedValue('RETAIL');

            await service.resolve(mockCtx, 'v1');

            expect(branchSettingsService.resolveEffective).toHaveBeenCalledWith(
                mockCtx,
                'branch-central',
            );
            expect(discountRuleService.getBestPercent).toHaveBeenCalledWith(
                mockCtx,
                'RETAIL',
                expect.anything(),
                expect.any(Date),
                expect.anything(),
                expect.anything(),
                null,
                undefined,
                undefined,
            );
            delete (mockCtx as unknown as { activeUserId?: string }).activeUserId;
        });

        it('returns null prices when a BranchSettings row resolves but its price type has no PriceEntry for the variant', async () => {
            variantsById.v1 = brandVariant('v1', 'lukoil', 100);
            priceEntryService.getPriceTypeCodeForUser.mockResolvedValue(null);
            branchSettingsService.resolveEffective.mockResolvedValue({
                branchId: 'branch-central',
                defaultPriceTypeId: 'pt-retail-id',
            });
            priceEntryService.getPriceTypeCodeById.mockResolvedValue('RETAIL');
            priceEntryService.getForVariant.mockResolvedValue(null);

            const result = await service.resolve(mockCtx, 'v1');

            expect(result).toEqual({ customerPrice: null, compareAtPrice: null });
            expect(discountRuleService.getBestPercent).not.toHaveBeenCalled();
        });

        it('does not fall back when the caller already has a resolvable own price (SPECIAL price type)', async () => {
            variantsById.v1 = brandVariant('v1', 'lukoil', 100, 900);
            priceEntryService.getPriceTypeCodeForUser.mockResolvedValue('SPECIAL');

            const result = await service.resolve(mockCtx, 'v1');

            expect(branchSettingsService.resolveEffective).not.toHaveBeenCalled();
            expect(result).toEqual({ customerPrice: 900, compareAtPrice: null });
        });
    });

    it('prices by the order.customerId, not the caller, when pricing a line on a real order', async () => {
        variantsById.v1 = brandVariant('v1', 'lukoil', 100);
        const order = { customerId: 'cust-42', lines: [] } as unknown as Order;

        await service.resolve(mockCtx, 'v1', { order, quantity: 1 });

        expect(priceEntryService.getPriceTypeCodeForCustomer).toHaveBeenCalledWith(
            mockCtx,
            'cust-42',
        );
        expect(priceEntryService.getPriceTypeCodeForUser).not.toHaveBeenCalled();
        expect(discountRuleService.getBestPercent).toHaveBeenCalledWith(
            mockCtx,
            'RETAIL',
            expect.anything(),
            expect.any(Date),
            expect.anything(),
            expect.anything(),
            null,
            undefined,
            undefined,
        );
    });

    describe('resolveTiers', () => {
        it('returns an empty array when the customer has no price type', async () => {
            priceEntryService.getPriceTypeCodeForUser.mockResolvedValue(null);

            const result = await service.resolveTiers(mockCtx, 'v1');

            expect(result).toEqual([]);
            expect(discountRuleService.getTiers).not.toHaveBeenCalled();
        });

        it('delegates to DiscountRuleService.getTiers with the variant facets', async () => {
            variantsById.v1 = brandVariant('v1', 'lukoil', 100);
            const tiers = [
                {
                    percent: 15,
                    minWeightKg: 500,
                    minAmount: null,
                    facetCode: 'brand',
                    facetValueCode: 'lukoil',
                },
            ];
            discountRuleService.getTiers.mockResolvedValue(tiers);

            const result = await service.resolveTiers(mockCtx, 'v1');

            expect(discountRuleService.getTiers).toHaveBeenCalledWith(
                mockCtx,
                'WHOLESALE',
                [{ facetCode: 'brand', valueCode: 'lukoil', name: 'lukoil' }],
                expect.any(Date),
                null,
                undefined,
            );
            expect(result).toBe(tiers);
        });

        it('returns an empty array when the variant has no PriceEntry for the price type', async () => {
            variantsById.v1 = brandVariant('v1', 'lukoil', 100);
            priceEntryService.getForVariant.mockResolvedValue(null);

            const result = await service.resolveTiers(mockCtx, 'v1');

            expect(result).toEqual([]);
            expect(discountRuleService.getTiers).not.toHaveBeenCalled();
        });
    });

    describe('resolveTierProgress', () => {
        it('returns null when there are no ladder tiers for the variant facets', async () => {
            variantsById.v1 = brandVariant('v1', 'lukoil', 100);
            discountRuleService.getTiers.mockResolvedValue([]);

            const order = { lines: [] } as unknown as Order;
            const result = await tierProgress.resolveTierProgress(mockCtx, 'v1', {
                order,
                quantity: 1,
            });

            expect(result).toBeNull();
        });

        it('returns progress toward the next unreached weight tier', async () => {
            variantsById.v1 = brandVariant('v1', 'lukoil', 100, 1000, 'Lukoil');
            discountRuleService.getTiers.mockResolvedValue([
                {
                    percent: 15,
                    minWeightKg: 500,
                    minAmount: null,
                    facetCode: 'brand',
                    facetValueCode: 'lukoil',
                },
                {
                    percent: 20,
                    minWeightKg: 1000,
                    minAmount: null,
                    facetCode: 'brand',
                    facetValueCode: 'lukoil',
                },
            ]);

            const order = { lines: [] } as unknown as Order;
            // 6 * 100kg = 600kg — past the 500kg rung, short of the 1000kg rung
            const result = await tierProgress.resolveTierProgress(mockCtx, 'v1', {
                order,
                quantity: 6,
            });

            expect(result).toEqual({
                facetName: 'Lukoil',
                metric: 'WEIGHT',
                current: 600,
                ordered: 600,
                missing: 400,
                currentPercent: 15,
                nextThreshold: 1000,
                nextPercent: 20,
            });
        });

        it('shows ordered, secured and missing when part of the order is not in stock (#514)', async () => {
            variantsById.v1 = brandVariant('v1', 'lukoil', 100, 1000, 'Lukoil');
            discountRuleService.getTiers.mockResolvedValue([
                {
                    percent: 15,
                    minWeightKg: 500,
                    minAmount: null,
                    facetCode: 'brand',
                    facetValueCode: 'lukoil',
                },
            ]);
            freeStock.set('v1', 2);

            const result = await tierProgress.resolveTierProgress(mockCtx, 'v1', {
                order: { lines: [] } as unknown as Order,
                quantity: 6,
            });
            freeStock.clear();

            expect(result).toMatchObject({
                current: 200,
                ordered: 600,
                missing: 300,
                currentPercent: null,
                nextPercent: 15,
            });
        });

        it('reports no next tier once the top rung is reached', async () => {
            variantsById.v1 = brandVariant('v1', 'lukoil', 100, 1000, 'Lukoil');
            discountRuleService.getTiers.mockResolvedValue([
                {
                    percent: 15,
                    minWeightKg: 500,
                    minAmount: null,
                    facetCode: 'brand',
                    facetValueCode: 'lukoil',
                },
                {
                    percent: 20,
                    minWeightKg: 1000,
                    minAmount: null,
                    facetCode: 'brand',
                    facetValueCode: 'lukoil',
                },
            ]);

            const order = { lines: [] } as unknown as Order;
            const result = await tierProgress.resolveTierProgress(mockCtx, 'v1', {
                order,
                quantity: 12,
            });

            expect(result).toEqual({
                facetName: 'Lukoil',
                metric: 'WEIGHT',
                current: 1200,
                ordered: 1200,
                missing: null,
                currentPercent: 20,
                nextThreshold: null,
                nextPercent: null,
            });
        });

        it('returns null when the customer has no price type', async () => {
            priceEntryService.getPriceTypeCodeForUser.mockResolvedValue(null);

            const order = { lines: [] } as unknown as Order;
            const result = await tierProgress.resolveTierProgress(mockCtx, 'v1', {
                order,
                quantity: 1,
            });

            expect(result).toBeNull();
        });
    });

    // Issue #107: per-product promo rules (PromoRuleChanged), applied alongside the existing
    // facet/priceType-threshold percent via DiscountRuleService.getBestPromoPercent.
    describe('negative percent (markup, #281)', () => {
        const order = { lines: [] } as unknown as Order;
        beforeEach(() => {
            variantsById.v1 = {
                id: 'v1',
                facetValues: [],
                product: { facetValues: [], customFields: { externalId: 'prod-1' } },
                customFields: { unitWeightKg: 0, unitRatioToBase: 1 },
            };
            pricesByVariantId.v1 = 1000;
        });

        it('raises the price when a markup is the only matching rule', async () => {
            counterpartyDiscountRuleService.getBestPercent.mockResolvedValue(-5);

            const result = await service.resolve(mockCtx, 'v1', { order, quantity: 1 });

            expect(result.customerPrice).toBe(1050);
            expect(result.compareAtPrice).toBeNull();
        });

        it('applies a markup of zero-percent neighbours without clamping to the base price', async () => {
            discountRuleService.getBestPercent.mockResolvedValue(-10);

            const result = await service.resolve(mockCtx, 'v1', { order, quantity: 1 });

            expect(result.customerPrice).toBe(1100);
        });

        it('includes a threshold-0 markup in the catalog price, without an order and without a saving', async () => {
            counterpartyDiscountRuleService.getBestPercent.mockResolvedValue(-5);

            const result = await service.resolve(mockCtx, 'v1');

            expect(counterpartyDiscountRuleService.getBestPercent).toHaveBeenCalledWith(
                mockCtx,
                undefined,
                null,
                expect.any(String),
                expect.anything(),
                new Map(),
                0,
                expect.any(Date),
                undefined,
                undefined,
            );
            expect(result).toEqual({ customerPrice: 1050, compareAtPrice: null });
        });

        it('gives no struck-through price for a zero-percent rule', async () => {
            counterpartyDiscountRuleService.getBestPercent.mockResolvedValue(0);

            const result = await service.resolve(mockCtx, 'v1', { order, quantity: 1 });

            expect(result).toEqual({ customerPrice: 1000, compareAtPrice: null });
        });

        it('lets any better discount win over a markup', async () => {
            counterpartyDiscountRuleService.getBestPercent.mockResolvedValue(-5);
            discountRuleService.getBestPercent.mockResolvedValue(3);

            const result = await service.resolve(mockCtx, 'v1', { order, quantity: 1 });

            expect(result.customerPrice).toBe(970);
        });
    });

    describe('promo rules (issue #107)', () => {
        it('never evaluates a promo rule for catalog display (no orderContext)', async () => {
            variantsById.v1 = {
                id: 'v1',
                facetValues: [],
                product: { facetValues: [], customFields: { externalId: 'prod-gift' } },
                customFields: { unitWeightKg: 0, unitRatioToBase: 1 },
            };

            await service.resolve(mockCtx, 'v1');

            expect(promoDiscountRuleService.getBestPromoPercent).not.toHaveBeenCalled();
        });

        it('applies a promo percent on top of the facet percent, picking the higher of the two', async () => {
            variantsById.v1 = {
                id: 'v1',
                facetValues: [],
                product: { facetValues: [], customFields: { externalId: 'prod-gift' } },
                customFields: { unitWeightKg: 0, unitRatioToBase: 1 },
            };
            pricesByVariantId.v1 = 1000;
            discountRuleService.getBestPercent.mockResolvedValue(10);
            promoDiscountRuleService.getBestPromoPercent.mockResolvedValue(99);

            const order = { lines: [] } as unknown as Order;
            const result = await service.resolve(mockCtx, 'v1', { order, quantity: 1 });

            expect(result.customerPrice).toBe(10); // 1000 * (1 - 99/100)
            expect(result.compareAtPrice).toBe(1000);
        });

        it("passes this variant's own erpId with its order quantity to getBestPromoPercent", async () => {
            variantsById.v1 = {
                id: 'v1',
                facetValues: [],
                product: { facetValues: [], customFields: { externalId: 'prod-trigger' } },
                customFields: { unitWeightKg: 0, unitRatioToBase: 1 },
            };

            const order = { lines: [] } as unknown as Order;
            await service.resolve(mockCtx, 'v1', { order, quantity: 4 });

            expect(promoDiscountRuleService.getBestPromoPercent).toHaveBeenCalledWith(
                mockCtx,
                'prod-trigger',
                expect.any(Date),
                new Map([['prod-trigger', 4]]),
                undefined,
                undefined,
            );
        });

        it('sums this variant plus other order lines by product erpId for the promo quantity check', async () => {
            variantsById.v1 = {
                id: 'v1',
                facetValues: [],
                product: { facetValues: [], customFields: { externalId: 'prod-trigger' } },
                customFields: { unitWeightKg: 0, unitRatioToBase: 1 },
            };
            variantsById.v2 = {
                id: 'v2',
                facetValues: [],
                product: { facetValues: [], customFields: { externalId: 'prod-trigger' } },
                customFields: { unitWeightKg: 0, unitRatioToBase: 1 },
            };

            const order = {
                lines: [{ productVariantId: 'v2', quantity: 2 }],
            } as unknown as Order;
            await service.resolve(mockCtx, 'v1', { order, quantity: 1 });

            const quantities = promoDiscountRuleService.getBestPromoPercent.mock.calls[0][3] as Map<
                string,
                number
            >;
            expect(quantities.get('prod-trigger')).toBe(3);
        });

        it('falls back to the facet percent when no promo rule qualifies', async () => {
            variantsById.v1 = {
                id: 'v1',
                facetValues: [],
                product: { facetValues: [], customFields: { externalId: 'prod-x' } },
                customFields: { unitWeightKg: 0, unitRatioToBase: 1 },
            };
            pricesByVariantId.v1 = 1000;
            discountRuleService.getBestPercent.mockResolvedValue(10);
            promoDiscountRuleService.getBestPromoPercent.mockResolvedValue(null);

            const order = { lines: [] } as unknown as Order;
            const result = await service.resolve(mockCtx, 'v1', { order, quantity: 1 });

            expect(result.customerPrice).toBe(900);
        });
    });

    describe('counterparty/contract-scoped ERP discount rules (issue #108)', () => {
        it('evaluates only threshold-0 counterparty rules for catalog display (no orderContext)', async () => {
            variantsById.v1 = {
                id: 'v1',
                facetValues: [],
                product: { facetValues: [], customFields: { externalId: 'prod-1' } },
                customFields: { unitWeightKg: 0, unitRatioToBase: 1 },
            };

            await service.resolve(mockCtx, 'v1');

            expect(counterpartyDiscountRuleService.getBestPercent).toHaveBeenCalledWith(
                mockCtx,
                undefined,
                null,
                expect.any(String),
                expect.anything(),
                new Map(),
                0,
                expect.any(Date),
                undefined,
                undefined,
            );
        });

        it('max-wins: a counterparty-rule percent higher than the facet/promo percents wins', async () => {
            variantsById.v1 = {
                id: 'v1',
                facetValues: [],
                product: { facetValues: [], customFields: { externalId: 'prod-1' } },
                customFields: { unitWeightKg: 0, unitRatioToBase: 1 },
            };
            pricesByVariantId.v1 = 1000;
            discountRuleService.getBestPercent.mockResolvedValue(10);
            promoDiscountRuleService.getBestPromoPercent.mockResolvedValue(20);
            counterpartyDiscountRuleService.getBestPercent.mockResolvedValue(35);

            const order = { lines: [] } as unknown as Order;
            const result = await service.resolve(mockCtx, 'v1', { order, quantity: 1 });

            expect(result.customerPrice).toBe(650); // 1000 * (1 - 35/100)
        });

        it('max-wins: does not stack with the facet/promo percents — the facet percent still wins when higher', async () => {
            variantsById.v1 = {
                id: 'v1',
                facetValues: [],
                product: { facetValues: [], customFields: { externalId: 'prod-1' } },
                customFields: { unitWeightKg: 0, unitRatioToBase: 1 },
            };
            pricesByVariantId.v1 = 1000;
            discountRuleService.getBestPercent.mockResolvedValue(40);
            promoDiscountRuleService.getBestPromoPercent.mockResolvedValue(null);
            counterpartyDiscountRuleService.getBestPercent.mockResolvedValue(15);

            const order = { lines: [] } as unknown as Order;
            const result = await service.resolve(mockCtx, 'v1', { order, quantity: 1 });

            expect(result.customerPrice).toBe(600); // 1000 * (1 - 40/100), never 40+15
        });

        it('falls back to null (no discount) when no source qualifies', async () => {
            variantsById.v1 = {
                id: 'v1',
                facetValues: [],
                product: { facetValues: [], customFields: { externalId: 'prod-1' } },
                customFields: { unitWeightKg: 0, unitRatioToBase: 1 },
            };
            pricesByVariantId.v1 = 1000;
            discountRuleService.getBestPercent.mockResolvedValue(null);
            promoDiscountRuleService.getBestPromoPercent.mockResolvedValue(null);
            counterpartyDiscountRuleService.getBestPercent.mockResolvedValue(null);

            const order = { lines: [] } as unknown as Order;
            const result = await service.resolve(mockCtx, 'v1', { order, quantity: 1 });

            expect(result.customerPrice).toBe(1000);
            expect(result.compareAtPrice).toBeNull();
        });
    });

    describe('published commercial policies', () => {
        const policy = { number: '0000000001', version: 1 };
        const priceWith = async (rules: unknown): Promise<number | null> => {
            variantsById.v1 = brandVariant('v1', 'lukoil', 100);
            pricesByVariantId.v1 = 1000;
            discountRuleService.getBestPercent.mockResolvedValue(30);
            counterpartyDiscountRuleService.getBestPercent.mockResolvedValue(10);
            commercialPolicies.priceRules.mockResolvedValue(rules);
            return (await service.resolve(mockCtx, 'v1')).customerPrice;
        };

        it('cuts the discount to a published cap', async () => {
            expect(await priceWith({ priority: null, cap: { percent: 15, policy } })).toBe(850);
        });

        it('takes the step a published priority puts first', async () => {
            const priority = { order: ['special-terms', 'marketing', 'operative'], policy };
            expect(await priceWith({ priority, cap: null })).toBe(900);
        });

        it('asks with the property values of the variant', async () => {
            await priceWith({ priority: null, cap: null });

            expect(commercialPolicies.priceRules).toHaveBeenCalledWith(
                mockCtx,
                {
                    counterpartyId: null,
                    facetValues: [{ facetCode: 'brand', valueCode: 'lukoil', name: 'lukoil' }],
                },
                undefined,
            );
        });
    });
});
