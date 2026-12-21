import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { ListQueryBuilder, RequestContext } from '@vendure/core';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { OrderVisibilityService } from '../../order-visibility.service';

function mockQueryBuilder(): Record<string, ReturnType<typeof vi.fn>> {
    const qb: Record<string, ReturnType<typeof vi.fn>> = { alias: vi.fn() as unknown as never };
    (qb as unknown as { alias: string }).alias = 'order';
    (qb as unknown as { expressionMap: unknown }).expressionMap = { joinAttributes: [] };
    qb.leftJoinAndSelect = vi.fn(() => qb);
    qb.leftJoin = vi.fn(() => qb);
    qb.andWhere = vi.fn(() => qb);
    qb.getManyAndCount = vi.fn(async () => [[], 0]);
    return qb;
}

const mockCtx = {} as unknown as RequestContext;

describe('OrderVisibilityService', () => {
    let listQueryBuilder: { build: ReturnType<typeof vi.fn> };
    let accessScopeService: {
        resolveOrderScope: ReturnType<typeof vi.fn>;
        applyOwnCounterpartyFilter: ReturnType<typeof vi.fn>;
        managerClause: AccessScopeService['managerClause'];
    };
    let service: OrderVisibilityService;
    let qb: ReturnType<typeof mockQueryBuilder>;

    beforeEach(() => {
        qb = mockQueryBuilder();
        listQueryBuilder = { build: vi.fn(() => qb) };
        accessScopeService = {
            resolveOrderScope: vi.fn(),
            managerClause: (...args: Parameters<AccessScopeService['managerClause']>) =>
                new AccessScopeService({} as never, {} as never, {} as never).managerClause(
                    ...args,
                ),
            // Real implementation (mirrors AccessScopeService.applyOwnCounterpartyFilter) rather
            // than a no-op stub — these tests assert the actual SQL fragment produced.
            applyOwnCounterpartyFilter: vi.fn(
                (builder, alias, scope: { administratorId?: string }) => {
                    builder.andWhere(
                        `(${alias}."assignedManagerId" = :ownScopeAdminId OR EXISTS (
                SELECT 1 FROM counterparty_team_member ctm
                WHERE ctm."counterpartyId" = ${alias}.id
                AND ctm."administratorId" = :ownScopeAdminId
            ))`,
                        { ownScopeAdminId: scope.administratorId ?? null },
                    );
                },
            ),
        };
        service = new OrderVisibilityService(
            listQueryBuilder as unknown as ListQueryBuilder,
            accessScopeService as unknown as AccessScopeService,
        );
    });

    it('a count-only request joins no lines or fulfillments and runs a plain COUNT', async () => {
        accessScopeService.resolveOrderScope.mockResolvedValue({ kind: 'all' });
        qb.orderBy = vi.fn(() => qb);
        qb.select = vi.fn(() => qb);
        qb.getRawOne = vi.fn(async () => ({ total: '7' }));

        const result = await service.findVisible(mockCtx, { take: 0 });

        expect(result).toEqual({ items: [], totalItems: 7 });
        expect(listQueryBuilder.build.mock.calls[0][2].relations).toEqual([]);
        expect(qb.getManyAndCount).not.toHaveBeenCalled();
    });

    it('filters by assignedManagerId OR team membership for "own" scope', async () => {
        accessScopeService.resolveOrderScope.mockResolvedValue({
            kind: 'own',
            administratorId: 'admin-1',
        });

        await service.findVisible(mockCtx);

        expect(accessScopeService.applyOwnCounterpartyFilter).toHaveBeenCalledWith(
            qb,
            'counterparty',
            { kind: 'own', administratorId: 'admin-1' },
        );
    });

    it('resolves the order branch at read time for "department" scope, with no IS NULL carve-out', async () => {
        accessScopeService.resolveOrderScope.mockResolvedValue({
            kind: 'department',
            departmentId: 'dept-1',
            branchId: 'branch-1',
        });

        await service.findVisible(mockCtx);

        const [sql, params] = qb.andWhere.mock.calls[0];
        expect(sql).toContain('"tpj"."servicingBranchId"');
        expect(sql).toContain('counterparty."branchId"');
        expect(sql).not.toContain('SELECT');
        expect(qb.leftJoin).toHaveBeenCalledWith('trading_point', 'tpj', expect.any(String));
        expect(sql).not.toContain('customFieldsBranchid');
        expect(sql).not.toContain('IS NULL');
        expect(sql).not.toContain('departmentId');
        expect(params).toEqual({ branchId: 'branch-1' });
    });

    it('applies no extra filter for "all" scope', async () => {
        accessScopeService.resolveOrderScope.mockResolvedValue({ kind: 'all' });

        await service.findVisible(mockCtx);

        expect(qb.andWhere).not.toHaveBeenCalled();
    });

    it('filters by managerId when provided, in addition to scope', async () => {
        accessScopeService.resolveOrderScope.mockResolvedValue({ kind: 'all' });

        await service.findVisible(mockCtx, undefined, 'admin-9');

        expect(qb.andWhere).toHaveBeenCalledWith(
            'counterparty.assignedManagerId = :filterManagerId',
            {
                filterManagerId: 'admin-9',
            },
        );
    });

    it('filters by customerId when provided, in addition to scope', async () => {
        accessScopeService.resolveOrderScope.mockResolvedValue({ kind: 'all' });

        await service.findVisible(mockCtx, undefined, undefined, 'cust-9');

        expect(qb.andWhere).toHaveBeenCalledWith('customer.id = :filterCustomerId', {
            filterCustomerId: 'cust-9',
        });
    });

    it('searches code, phone, company name and INN through a union of id lookups', async () => {
        accessScopeService.resolveOrderScope.mockResolvedValue({ kind: 'all' });

        await service.findVisible(mockCtx, undefined, undefined, undefined, 'acme');

        expect(qb.andWhere).toHaveBeenCalledWith(expect.stringContaining('UNION'), {
            term: '%acme%',
            codeTerm: '%acme%',
        });
    });

    it('rejects a search longer than 200 characters on the options path', async () => {
        accessScopeService.resolveOrderScope.mockResolvedValue({ kind: 'all' });

        await expect(
            service.findVisible(mockCtx, undefined, undefined, undefined, 'x'.repeat(201)),
        ).rejects.toThrow(/limited to 200/);
        await expect(
            service.findVisible(mockCtx, undefined, undefined, undefined, 'x'.repeat(200)),
        ).resolves.toBeDefined();
    });

    it('does not add a search filter when search is empty', async () => {
        accessScopeService.resolveOrderScope.mockResolvedValue({ kind: 'all' });

        await service.findVisible(mockCtx);

        expect(qb.andWhere).not.toHaveBeenCalled();
    });

    it('joins customer and counterparty before applying scope', async () => {
        accessScopeService.resolveOrderScope.mockResolvedValue({ kind: 'all' });

        await service.findVisible(mockCtx);

        expect(qb.leftJoinAndSelect).toHaveBeenCalledWith('order.customer', 'customer');
        expect(qb.leftJoin).toHaveBeenCalled();
    });
});
