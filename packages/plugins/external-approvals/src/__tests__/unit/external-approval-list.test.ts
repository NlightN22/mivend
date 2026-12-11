import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '@vendure/core';
import type { SelectQueryBuilder } from 'typeorm';

vi.mock('@mivend/plugin-erp-order', () => ({
    ErpOrderPlugin: class {},
    OrderVisibilityService: class {},
    orderCounterpartyJoinSql: () => 'true',
}));
vi.mock('@mivend/plugin-sales-planning', () => ({
    SalesPlanPartVisibilityService: class {},
    SalesPlanReadService: class {},
}));

import { approvalCardUrl } from '../../list/approval-card-url';
import { applyListFilter, applyListSort } from '../../list/external-approval-list-query';
import { ExternalApprovalListService } from '../../list/external-approval-list.service';

function fakeQb(): { qb: SelectQueryBuilder<object>; where: string[]; orderBy: string[] } {
    const where: string[] = [];
    const orderBy: string[] = [];
    const qb = {
        andWhere: (sql: string) => (where.push(sql), qb),
        orderBy: (sql: string) => (orderBy.push(sql), qb),
        addOrderBy: (sql: string) => (orderBy.push(sql), qb),
    };
    return { qb: qb as never, where, orderBy };
}

describe('approvalCardUrl', () => {
    it('builds the card from the base URL and the approval id', () => {
        expect(approvalCardUrl('https://approvals.example.com/api', 'ap-1')).toBe(
            'https://approvals.example.com/approvals/ap-1',
        );
    });

    it('builds the card on the UI host from the API base URL', () => {
        expect(approvalCardUrl('https://work.komponent-m.ru/api/v1', 'ap-1')).toBe(
            'https://work.komponent-m.ru/approvals/ap-1',
        );
    });

    it('encodes the id and gives no link without an id, a base URL or a valid base URL', () => {
        expect(approvalCardUrl('https://a.example.com', 'a/b')).toBe(
            'https://a.example.com/approvals/a%2Fb',
        );
        expect(approvalCardUrl('https://a.example.com', null)).toBeNull();
        expect(approvalCardUrl(undefined, 'ap-1')).toBeNull();
        expect(approvalCardUrl('not a url', 'ap-1')).toBeNull();
    });
});

describe('external approval list query', () => {
    it('filters only whitelisted fields and sorts only whitelisted fields', () => {
        const { qb, where, orderBy } = fakeQb();
        applyListFilter(qb, { state: { eq: 'waiting' } });
        expect(where[0]).toContain('"r"."state"');
        expect(() => applyListFilter(qb, { requestBody: { eq: 'x' } })).toThrow();
        expect(() => applyListSort(qb, { approvalId: 'ASC' })).toThrow();
        applyListSort(qb, { createdAt: 'ASC' });
        expect(orderBy[0]).toBe('"r"."createdAt"');
    });
});

function service(
    permissions: string[],
    plans: { wholePlanIds: number[] | null; anchorLineIds: number[] },
    orders: unknown,
) {
    const where: Array<[string, Record<string, unknown>]> = [];
    const candidateQb = {
        select: () => candidateQb,
        andWhere: () => candidateQb,
        limit: () => candidateQb,
        getRawMany: async () => [{ documentId: '5' }, { documentId: '6' }],
        getRawOne: async () => ({ total: '0' }),
    };
    const qb = {
        from: () => qb,
        andWhere: (sql: string, params: Record<string, unknown>) => (where.push([sql, params]), qb),
        clone: () => candidateQb,
        select: () => qb,
        getRawOne: async () => ({ total: '0' }),
    };
    const svc = new ExternalApprovalListService(
        { getRepository: () => ({ manager: { createQueryBuilder: () => qb } }) } as never,
        { visibleIdsAmong: async () => orders } as never,
        { visibleParts: async () => plans } as never,
        { instanceType: 'central' },
    );
    const ctx = {
        userHasPermissions: (p: string[]) => permissions.includes(p[0]),
    } as RequestContext;
    return { svc, ctx, where };
}

describe('ExternalApprovalListService scope', () => {
    it('limits order rows to the visible order ids and plan rows to the visible plans', async () => {
        const { svc, ctx, where } = service(
            ['ReadOrder', 'ReadSalesPlans'],
            { wholePlanIds: [7], anchorLineIds: [31] },
            new Set(['5']),
        );
        await svc.list(ctx, { take: 0 });
        expect(where[0][0]).toContain('"r"."documentId" = ANY(:scopeOrderIds)');
        expect(where[0][0]).toContain('scopePlanIds');
        expect(where[0][0]).toContain('scopeAnchorIds');
        expect(where[0][1]).toMatchObject({
            scopeOrderIds: ['5'],
            scopePlanIds: ['7'],
            scopeAnchorIds: [31],
        });
    });

    it('shows every row of a kind to the company-wide scope and none without a read right', async () => {
        const all = service(
            ['ReadOrder', 'ReadSalesPlans'],
            { wholePlanIds: null, anchorLineIds: [] },
            null,
        );
        await all.svc.list(all.ctx, { take: 0 });
        expect(all.where[0][0]).toBe(
            `("r"."type" IN ('order', 'reservation') OR "r"."type" IN ('plan', 'plan-cancel'))`,
        );
        const none = service([], { wholePlanIds: [1], anchorLineIds: [] }, new Set(['5']));
        await none.svc.list(none.ctx, { take: 0 });
        expect(none.where[0][0]).toBe('1 = 0');
    });

    it('shows no order rows when none of the candidates is visible', async () => {
        const { svc, ctx, where } = service(
            ['ReadOrder'],
            { wholePlanIds: null, anchorLineIds: [] },
            new Set(),
        );
        await svc.list(ctx, { take: 0 });
        expect(where[0][0]).toBe('1 = 0');
    });

    it('shows only the plan parts whose anchor line is visible when no whole plan is', async () => {
        const { svc, ctx, where } = service(
            ['ReadSalesPlans'],
            { wholePlanIds: [], anchorLineIds: [31] },
            null,
        );
        await svc.list(ctx, { take: 0 });
        expect(where[0][0]).toBe(
            `(("r"."type" IN ('plan', 'plan-cancel') AND ("r"."anchorLineId" IN (:...scopeAnchorIds))))`,
        );
    });

    it('adds the slice set approvals only for the owner of KPIs', async () => {
        const owner = service(
            ['ManageSalesPlanKpis'],
            { wholePlanIds: [], anchorLineIds: [] },
            null,
        );
        await owner.svc.list(owner.ctx, { take: 0 });
        expect(owner.where[0][0]).toBe(`("r"."type" = 'slice-set')`);
        const reader = service(['ReadSalesPlans'], { wholePlanIds: null, anchorLineIds: [] }, null);
        await reader.svc.list(reader.ctx, { take: 0 });
        expect(reader.where[0][0]).not.toContain('slice-set');
    });

    it('shows no plan rows when no plan is visible', async () => {
        const { svc, ctx, where } = service(
            ['ReadSalesPlans'],
            { wholePlanIds: [], anchorLineIds: [] },
            null,
        );
        await svc.list(ctx, { take: 0 });
        expect(where[0][0]).toBe('1 = 0');
    });
});
