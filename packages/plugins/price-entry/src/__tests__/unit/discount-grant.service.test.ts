import { describe, it, expect, vi, beforeEach, Mock } from 'vitest';
import { ForbiddenError, UserInputError } from '@vendure/core';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import type { ApprovalRequestService } from '@mivend/plugin-approval-workflow';

import { DiscountGrantService } from '../../discount-grant.service';
import { DiscountRuleService } from '../../discount-rule.service';
import type { DiscountRegistryService } from '../../discount-registry.service';

function mockCtx(permissions: string[]): RequestContext {
    return {
        userHasPermissions: (p: string[]) => p.some(x => permissions.includes(x)),
    } as unknown as RequestContext;
}

// Left un-annotated on purpose: an explicit return type would defeat TS inference of the mock's
// real call signature.

interface MockQueryBuilderResult {
    leftJoinAndSelect: Mock;
    where: Mock;
    andWhere: Mock;
    orderBy: Mock;
    addOrderBy: Mock;
    skip: Mock;
    take: Mock;
    getCount: Mock<() => Promise<number>>;
    getMany: Mock<() => Promise<unknown[]>>;
    getManyAndCount: Mock<() => Promise<[unknown[], number]>>;
}

function mockQueryBuilder(getManyResult: unknown[] = [], count = 0): MockQueryBuilderResult {
    const qb = {
        leftJoinAndSelect: vi.fn(),
        where: vi.fn(),
        andWhere: vi.fn(),
        orderBy: vi.fn(),
        addOrderBy: vi.fn(),
        skip: vi.fn(),
        take: vi.fn(),
        getCount: vi.fn(async () => count),
        getMany: vi.fn(async () => getManyResult),
        getManyAndCount: vi.fn(async () => [getManyResult, count] as [unknown[], number]),
    };
    qb.leftJoinAndSelect.mockReturnValue(qb);
    qb.where.mockReturnValue(qb);
    qb.andWhere.mockReturnValue(qb);
    qb.orderBy.mockReturnValue(qb);
    qb.addOrderBy.mockReturnValue(qb);
    qb.skip.mockReturnValue(qb);
    qb.take.mockReturnValue(qb);
    return qb;
}

const validInput = {
    priceTypeCode: 'WHOLESALE',
    facetCode: 'brand',
    facetValueCode: 'acme',
    percent: 7,
    validFrom: '2026-08-01T00:00:00.000Z',
    validTo: '2026-11-01T00:00:00.000Z',
    justification: 'Renewed for Q4, volume held steady',
};

describe('DiscountGrantService', () => {
    let discountRuleService: { upsert: ReturnType<typeof vi.fn> };
    let approvalRequestService: {
        createRequest: ReturnType<typeof vi.fn>;
        decide: ReturnType<typeof vi.fn>;
    };
    let grantRepo: {
        create: ReturnType<typeof vi.fn>;
        save: ReturnType<typeof vi.fn>;
        find: ReturnType<typeof vi.fn>;
        findOneOrFail: ReturnType<typeof vi.fn>;
        createQueryBuilder: ReturnType<typeof vi.fn>;
    };
    let ruleRepo: { findBy: ReturnType<typeof vi.fn> };
    let counterpartyRepo: { findBy: ReturnType<typeof vi.fn> };
    let connection: { getRepository: ReturnType<typeof vi.fn> };
    let qb: ReturnType<typeof mockQueryBuilder>;
    let discountRegistryService: {
        createFromRequest: ReturnType<typeof vi.fn>;
        markDecided: ReturnType<typeof vi.fn>;
        numberFor: ReturnType<typeof vi.fn>;
    };
    let workRequests: { file: ReturnType<typeof vi.fn> };
    let service: DiscountGrantService;

    beforeEach(() => {
        discountRuleService = { upsert: vi.fn(async (..._args: unknown[]) => ({ id: 'rule-1' })) };
        approvalRequestService = {
            createRequest: vi.fn(async () => ({ id: 'req-1' })),
            decide: vi.fn(),
        };
        qb = mockQueryBuilder();
        grantRepo = {
            create: vi.fn((input: unknown) => input),
            save: vi.fn(async (input: unknown) => input),
            find: vi.fn(async () => []),
            findOneOrFail: vi.fn(),
            createQueryBuilder: vi.fn(() => qb),
        };
        ruleRepo = { findBy: vi.fn(async () => []) };
        counterpartyRepo = { findBy: vi.fn(async () => []) };
        connection = {
            getRepository: vi.fn((_ctx: unknown, entity: { name?: string }) => {
                if (entity?.name === 'Counterparty') return counterpartyRepo;
                if (entity?.name === 'DiscountRule') return ruleRepo;
                return grantRepo;
            }),
        };
        discountRegistryService = {
            createFromRequest: vi.fn(async () => ({
                id: 'entry-1',
                number: 'test-discount-number',
                status: 'pending',
            })),
            markDecided: vi.fn(async () => undefined),
            numberFor: vi.fn(async () => null),
        };
        workRequests = { file: vi.fn(async () => ({ id: 'e2', number: '77', status: 'pending' })) };
        service = new DiscountGrantService(
            discountRuleService as unknown as DiscountRuleService,
            approvalRequestService as unknown as ApprovalRequestService,
            connection as unknown as TransactionalConnection,
            discountRegistryService as unknown as DiscountRegistryService,
            { next: vi.fn(async () => 'test-discount-number') } as never,
            workRequests as never,
        );
    });

    describe('requestGrant', () => {
        it('always creates an approval request — there is no direct-apply tier', async () => {
            const ctx = mockCtx(['RequestDiscountGrantApproval']);
            const result = await service.requestGrant(ctx, validInput);

            expect(approvalRequestService.createRequest).toHaveBeenCalledWith(
                ctx,
                'discountGrantApproval',
                expect.objectContaining({ priceTypeCode: 'WHOLESALE', percent: 7 }),
            );
            expect(result).toEqual({
                id: 'entry-1',
                number: 'test-discount-number',
                status: 'pending',
            });
            expect(discountRuleService.upsert).not.toHaveBeenCalled();
        });

        it('rejects a caller without RequestDiscountGrantApproval', async () => {
            const ctx = mockCtx([]);
            await expect(service.requestGrant(ctx, validInput)).rejects.toThrow(ForbiddenError);
            expect(approvalRequestService.createRequest).not.toHaveBeenCalled();
        });

        it('rejects an empty justification instead of creating an unreviewable request', async () => {
            const ctx = mockCtx(['RequestDiscountGrantApproval']);
            await expect(
                service.requestGrant(ctx, { ...validInput, justification: '   ' }),
            ).rejects.toThrow(UserInputError);
            expect(approvalRequestService.createRequest).not.toHaveBeenCalled();
        });

        it('sends a customer-scoped grant to the approvals service with ids as strings, not the internal workflow', async () => {
            const ctx = mockCtx(['RequestDiscountGrantApproval']);
            // Vendure's ID scalar coerces [ID!] input to the id strategy's native type (number by default).
            const result = await service.requestGrant(ctx, {
                ...validInput,
                counterpartyIds: [1, 2] as unknown as string[],
            });

            expect(workRequests.file).toHaveBeenCalledWith(
                ctx,
                expect.objectContaining({ priceTypeCode: 'WHOLESALE' }),
                ['1', '2'],
            );
            expect(result).toEqual({ id: 'e2', number: '77', status: 'pending' });
            expect(approvalRequestService.createRequest).not.toHaveBeenCalled();
        });
    });

    describe('decideAndApply', () => {
        it('refuses to decide a request of a hidden price type before deciding anything', async () => {
            grantRepo.findOneOrFail.mockResolvedValue({
                requestType: 'discountGrantApproval',
                payload: JSON.stringify({ ...validInput, priceTypeCode: 'purchase' }),
            });
            const ctx = mockCtx(['ApproveDiscountRequest']);

            await expect(
                service.decideAndApply(ctx, 'req-1', 'approved', undefined, ['WHOLESALE']),
            ).rejects.toBeInstanceOf(ForbiddenError);
            expect(approvalRequestService.decide).not.toHaveBeenCalled();
        });

        it('treats an empty allowed list as deny for a grant request', async () => {
            grantRepo.findOneOrFail.mockResolvedValue({
                requestType: 'discountGrantApproval',
                payload: JSON.stringify(validInput),
            });
            await expect(
                service.decideAndApply(mockCtx([]), 'req-1', 'approved', undefined, []),
            ).rejects.toBeInstanceOf(ForbiddenError);
        });

        it('materializes a DiscountRule once the request is approved', async () => {
            approvalRequestService.decide.mockResolvedValue({
                id: 'req-1',
                status: 'approved',
                requestType: 'discountGrantApproval',
                payload: JSON.stringify({ ...validInput, supersedesDiscountRuleId: null }),
            });
            const ctx = mockCtx(['ApproveDiscountRequest']);

            await service.decideAndApply(ctx, 'req-1', 'approved', 'ok');

            expect(discountRuleService.upsert).toHaveBeenCalledWith(
                ctx,
                expect.objectContaining({
                    erpId: 'portal-req-1',
                    priceTypeCode: 'WHOLESALE',
                    facetCode: 'brand',
                    facetValueCode: 'acme',
                    percent: 7,
                }),
            );
        });

        it('does not materialize a rule when the request is rejected', async () => {
            approvalRequestService.decide.mockResolvedValue({
                id: 'req-1',
                status: 'rejected',
                requestType: 'discountGrantApproval',
                payload: '{}',
            });
            const ctx = mockCtx(['ApproveDiscountRequest']);

            await service.decideAndApply(ctx, 'req-1', 'rejected');

            expect(discountRuleService.upsert).not.toHaveBeenCalled();
        });

        it('does not materialize a rule for a different requestType', async () => {
            approvalRequestService.decide.mockResolvedValue({
                id: 'req-2',
                status: 'approved',
                requestType: 'priceAdjustmentApproval',
                payload: '{}',
            });
            const ctx = mockCtx(['ApproveDiscountRequest']);

            await service.decideAndApply(ctx, 'req-2', 'approved');

            expect(discountRuleService.upsert).not.toHaveBeenCalled();
        });

        it('creates a company-wide DiscountGrant when no counterpartyIds are given', async () => {
            approvalRequestService.decide.mockResolvedValue({
                id: 'req-1',
                status: 'approved',
                requestType: 'discountGrantApproval',
                payload: JSON.stringify({ ...validInput, supersedesDiscountRuleId: null }),
            });
            const ctx = mockCtx(['ApproveDiscountRequest']);

            await service.decideAndApply(ctx, 'req-1', 'approved', 'ok');

            expect(counterpartyRepo.findBy).not.toHaveBeenCalled();
            expect(grantRepo.save).toHaveBeenCalledWith(
                expect.objectContaining({
                    scopeType: 'all',
                    discountRuleId: 'rule-1',
                    counterparties: [],
                }),
            );
        });

        it('gives the grant the number its request was filed under', async () => {
            discountRegistryService.numberFor.mockResolvedValue('1000000042');
            approvalRequestService.decide.mockResolvedValue({
                id: 'req-1',
                status: 'approved',
                requestType: 'discountGrantApproval',
                payload: JSON.stringify({ ...validInput, supersedesDiscountRuleId: null }),
            });

            await service.decideAndApply(mockCtx(['ApproveDiscountRequest']), 'req-1', 'approved');

            expect(grantRepo.save).toHaveBeenCalledWith(
                expect.objectContaining({ number: '1000000042' }),
            );
        });

        it('creates a customer-scoped DiscountGrant when counterpartyIds are given', async () => {
            counterpartyRepo.findBy.mockResolvedValue([{ id: 'cp-1' }, { id: 'cp-2' }]);
            approvalRequestService.decide.mockResolvedValue({
                id: 'req-1',
                status: 'approved',
                requestType: 'discountGrantApproval',
                payload: JSON.stringify({
                    ...validInput,
                    supersedesDiscountRuleId: null,
                    counterpartyIds: ['cp-1', 'cp-2'],
                }),
            });
            const ctx = mockCtx(['ApproveDiscountRequest']);

            await service.decideAndApply(ctx, 'req-1', 'approved', 'ok');

            expect(grantRepo.save).toHaveBeenCalledWith(
                expect.objectContaining({
                    scopeType: 'customer',
                    counterparties: [{ id: 'cp-1' }, { id: 'cp-2' }],
                }),
            );
        });
    });

    describe('findForCounterparty', () => {
        // The SQL-side status filter and computeGrantStatus()'s row label must agree, so both use the
        // same `now`.
        const ctx = mockCtx([]);

        it('applies search as a substring match against the grant number', async () => {
            await service.findForCounterparty(ctx, 'cp-1', { search: '42' });

            expect(qb.andWhere).toHaveBeenCalledWith('grant.number ILIKE :search', {
                search: '%42%',
            });
        });

        it('applies take/skip for pagination, defaulting to take=50/skip=0', async () => {
            await service.findForCounterparty(ctx, 'cp-1');
            expect(qb.take).toHaveBeenCalledWith(50);
            expect(qb.skip).toHaveBeenCalledWith(0);

            await service.findForCounterparty(ctx, 'cp-1', { take: 10, skip: 20 });
            expect(qb.take).toHaveBeenCalledWith(10);
            expect(qb.skip).toHaveBeenCalledWith(20);
        });

        it('filters by status=expired via validTo < now', async () => {
            await service.findForCounterparty(ctx, 'cp-1', { status: 'expired' });
            expect(qb.andWhere).toHaveBeenCalledWith(
                'grant.validTo < :now',
                expect.objectContaining({ now: expect.any(Date) }),
            );
        });

        it('filters by status=expiring-soon via a validTo window', async () => {
            await service.findForCounterparty(ctx, 'cp-1', { status: 'expiring-soon' });
            expect(qb.andWhere).toHaveBeenCalledWith(
                'grant.validTo >= :now AND grant.validTo < :soon',
                expect.objectContaining({ now: expect.any(Date), soon: expect.any(Date) }),
            );
        });

        it("computes each returned item's status consistently with a soon-expiring validTo", async () => {
            const now = Date.now();
            const grant = {
                id: 'g-1',
                discountRuleId: 'rule-1',
                validTo: new Date(now + 5 * 24 * 60 * 60 * 1000), // 5 days out — inside the 14-day window
                scopeType: 'all' as const,
            };
            qb.getMany.mockResolvedValue([grant]);
            qb.getCount.mockResolvedValue(1);
            ruleRepo.findBy.mockResolvedValue([
                { id: 'rule-1', facetValueCode: 'acme', percent: 10 },
            ]);

            const result = await service.findForCounterparty(ctx, 'cp-1');

            expect(result.items[0]).toMatchObject({ id: 'g-1', status: 'expiring-soon' });
            expect(result.totalItems).toBe(1);
        });

        it('drops a grant whose DiscountRule no longer exists, rather than throwing', async () => {
            qb.getMany.mockResolvedValue([
                {
                    id: 'g-1',
                    discountRuleId: 'missing-rule',
                    validTo: new Date(),
                    scopeType: 'all' as const,
                },
            ]);
            ruleRepo.findBy.mockResolvedValue([]);

            const result = await service.findForCounterparty(ctx, 'cp-1');

            expect(result.items).toEqual([]);
        });

        it('returns an empty page without querying DiscountRule when no grants match', async () => {
            qb.getMany.mockResolvedValue([]);
            qb.getCount.mockResolvedValue(0);

            const result = await service.findForCounterparty(ctx, 'cp-1');

            expect(result).toEqual({ items: [], totalItems: 0 });
            expect(ruleRepo.findBy).not.toHaveBeenCalled();
        });
    });

    describe('findExpiringSoon', () => {
        it('queries only customer-scoped grants, ordered by soonest expiry', async () => {
            const ctx = mockCtx([]);
            await service.findExpiringSoon(ctx, 14, ['retail']);

            expect(qb.where).toHaveBeenCalledWith('grant.scopeType = :customer', {
                customer: 'customer',
            });
            expect(qb.orderBy).toHaveBeenCalledWith('grant.validTo', 'ASC');
            expect(qb.take).toHaveBeenCalledWith(50);
            expect(qb.andWhere).toHaveBeenCalledWith(expect.stringContaining('discount_rule'), {
                allowedPriceTypeCodes: ['retail'],
            });
        });

        it('returns the top page together with the full count', async () => {
            const topGrant = { id: 'g1' };
            qb.getManyAndCount.mockResolvedValue([[topGrant], 120]);
            const result = await service.findExpiringSoon(mockCtx([]), 14, ['retail']);

            expect(result).toEqual({ items: [topGrant], totalItems: 120 });
        });

        it('hides grants of a price type the viewer cannot see (empty allow-list matches nothing)', async () => {
            await service.findExpiringSoon(mockCtx([]), 14, []);

            expect(qb.andWhere).toHaveBeenCalledWith(expect.stringContaining('discount_rule'), {
                allowedPriceTypeCodes: [''],
            });
        });
    });

    describe('DiscountRegistryService integration', () => {
        it('creates a registry entry when a grant is requested', async () => {
            const ctx = mockCtx(['RequestDiscountGrantApproval']);
            await service.requestGrant(ctx, validInput);

            expect(discountRegistryService.createFromRequest).toHaveBeenCalledWith(
                ctx,
                expect.objectContaining({ approvalRequestId: 'req-1', priceTypeCode: 'WHOLESALE' }),
            );
        });

        it('marks the registry entry materialized when approved', async () => {
            approvalRequestService.decide.mockResolvedValue({
                id: 'req-1',
                status: 'approved',
                requestType: 'discountGrantApproval',
                payload: JSON.stringify({ ...validInput, supersedesDiscountRuleId: null }),
            });
            const ctx = mockCtx(['ApproveDiscountRequest']);

            await service.decideAndApply(ctx, 'req-1', 'approved', 'ok');

            expect(discountRegistryService.markDecided).toHaveBeenCalledWith(
                ctx,
                'req-1',
                'materialized',
                'rule-1',
            );
        });

        it('marks the registry entry rejected when rejected', async () => {
            approvalRequestService.decide.mockResolvedValue({
                id: 'req-1',
                status: 'rejected',
                requestType: 'discountGrantApproval',
                payload: '{}',
            });
            const ctx = mockCtx(['ApproveDiscountRequest']);

            await service.decideAndApply(ctx, 'req-1', 'rejected');

            expect(discountRegistryService.markDecided).toHaveBeenCalledWith(
                ctx,
                'req-1',
                'rejected',
            );
        });
    });
});
