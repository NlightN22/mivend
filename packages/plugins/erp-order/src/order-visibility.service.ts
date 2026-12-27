import { Injectable } from '@nestjs/common';
import {
    ID,
    ListQueryBuilder,
    Order,
    PaginatedList,
    RequestContext,
    UserInputError,
} from '@vendure/core';
import { OrderListOptions } from '@vendure/common/lib/generated-types';
import { SelectQueryBuilder } from 'typeorm';
import {
    getManyBounded,
    getPageAndCount,
    getRawManyBounded,
    likeTerm,
    normalizeDocumentNumber,
} from 'shared';
import { AccessScopeService } from '@mivend/plugin-access-control';
import { Counterparty } from '@mivend/plugin-counterparty';
import { orderBranchClause } from './order-branch-clause';
import { orderCounterpartyJoinSql } from './order-counterparty-join';
import { orderSearchSql } from './order-search-sql';
import { joinOrderTradingPoint } from './order-trading-point-join';

const MAX_SEARCH_LENGTH = 200;

// Must stay in sync with CounterpartyService.findVisible (access-control layer 3).
@Injectable()
export class OrderVisibilityService {
    constructor(
        private listQueryBuilder: ListQueryBuilder,
        private accessScopeService: AccessScopeService,
    ) {}

    // Split out so plugin-acquiring can add its payment-status filter before executing.
    // Can't move it there: plugin-erp-order can't depend on plugin-acquiring (circular package refs).
    async buildVisibleOrdersQuery(
        ctx: RequestContext,
        options?: OrderListOptions,
        managerId?: string,
        customerId?: string,
        search?: string,
        relations: string[] = [],
        countOnly = false,
        withTeam = false,
    ): Promise<SelectQueryBuilder<Order>> {
        // Vendure's Order.totalQuantity resolver throws unless lines and fulfillments are joined here.
        const qb = this.listQueryBuilder.build(Order, options, {
            ctx,
            relations: countOnly
                ? []
                : [
                      ...new Set([
                          'lines',
                          'fulfillments',
                          ...relations.filter(r => !r.startsWith('customer')),
                      ]),
                  ],
        });
        qb.leftJoinAndSelect(`${qb.alias}.customer`, 'customer').leftJoin(
            Counterparty,
            'counterparty',
            orderCounterpartyJoinSql(qb.alias),
        );

        await this.applyVisibility(qb, ctx, managerId, customerId, search, withTeam);
        return qb;
    }

    // qb must alias the order table and join `customer` and `counterparty` (orderCounterpartyJoinSql); a department scope adds the trading point itself.
    async applyVisibility(
        qb: SelectQueryBuilder<Order>,
        ctx: RequestContext,
        managerId?: string,
        customerId?: string,
        search?: string,
        withTeam = false,
    ): Promise<void> {
        const scope = await this.accessScopeService.resolveOrderScope(ctx);
        if (managerId) {
            qb.andWhere('counterparty.assignedManagerId = :filterManagerId', {
                filterManagerId: managerId,
            });
        }
        if (customerId) {
            qb.andWhere('customer.id = :filterCustomerId', { filterCustomerId: customerId });
        }
        if (search) {
            if (search.length > MAX_SEARCH_LENGTH) {
                throw new UserInputError(`Search is limited to ${MAX_SEARCH_LENGTH} characters`);
            }
            const term = likeTerm(search);
            // code's own term undoes the display-only dash (docs/identifiers.md) separately —
            // the other fields match the literal search term as-is.
            const codeTerm = likeTerm(normalizeDocumentNumber(search));
            qb.andWhere(orderSearchSql(qb.alias), { term, codeTerm });
        }

        switch (scope.kind) {
            case 'own':
                // Deliberately no branch restriction: key-account managers must see all orders for their accounts,
                // even those serviced at another branch (chain customers span branches).
                this.accessScopeService.applyOwnCounterpartyFilter(qb, 'counterparty', scope);
                break;
            case 'department': {
                // Never the placement snapshot: external orders have none and counterparties move (#263).
                joinOrderTradingPoint(qb, qb.alias);
                const branch = orderBranchClause('counterparty', scope.branchId ?? null);
                const managers = this.accessScopeService.managerClause(
                    scope,
                    'counterparty',
                    'visibleManagerIds',
                    withTeam,
                );
                qb.andWhere(`(${branch.sql}${managers ? ` OR ${managers.sql}` : ''})`, {
                    ...branch.params,
                    ...managers?.params,
                });
                break;
            }
            case 'all':
                break;
        }
    }

    // The read form: the reporting team's orders are visible too (a write lookup uses buildVisibleOrdersQuery without it).
    buildReadableOrdersQuery(
        ctx: RequestContext,
        options?: OrderListOptions,
    ): Promise<SelectQueryBuilder<Order>> {
        return this.buildVisibleOrdersQuery(
            ctx,
            options,
            undefined,
            undefined,
            undefined,
            [],
            false,
            true,
        );
    }

    // SQL predicate "the order whose id is in orderIdSql (a text column) is visible", checked per row, not over every order; null for scope 'all'.
    async visibleOrderPredicate(
        ctx: RequestContext,
        orderIdSql: string,
        withTeam = false,
    ): Promise<{ sql: string; params: Record<string, unknown> } | null> {
        const qb = await this.buildVisibleIdsQuery(ctx, withTeam);
        if (!qb) return null;
        qb.select('1').andWhere(
            `"${qb.alias}"."id" = CASE WHEN ${orderIdSql} ~ '^[1-9][0-9]{0,8}$' THEN ${orderIdSql}::int END`,
        );
        return { sql: `EXISTS (${qb.getQuery()})`, params: qb.getParameters() };
    }

    // Which of the given order ids the caller sees, checked per candidate and not over every order; null for scope 'all'.
    async visibleIdsAmong(
        ctx: RequestContext,
        orderIds: string[],
        withTeam = false,
    ): Promise<Set<string> | null> {
        const qb = await this.buildVisibleIdsQuery(ctx, withTeam);
        if (!qb) return null;
        if (orderIds.length === 0) return new Set();
        const ids = [...new Set(orderIds.filter(id => /^[1-9][0-9]{0,8}$/.test(id)))];
        const rows = await getRawManyBounded<{ id: string }>(
            qb
                .select(`CAST("${qb.alias}"."id" AS TEXT)`, 'id')
                .andWhere(`"${qb.alias}"."id" = ANY(CAST(:scopeCandidateIds AS int[]))`, {
                    scopeCandidateIds: ids,
                }),
            Math.max(ids.length, 1),
        );
        return new Set(rows.map(row => row.id));
    }

    // Without the lines and fulfillments joins: they only multiply rows when just ids are read.
    private async buildVisibleIdsQuery(
        ctx: RequestContext,
        withTeam: boolean,
    ): Promise<SelectQueryBuilder<Order> | null> {
        if ((await this.accessScopeService.resolveOrderScope(ctx)).kind === 'all') return null;
        const qb = this.listQueryBuilder.build(Order, undefined, { ctx, relations: [] });
        qb.leftJoin(`${qb.alias}.customer`, 'customer').leftJoin(
            Counterparty,
            'counterparty',
            orderCounterpartyJoinSql(qb.alias),
        );
        await this.applyVisibility(qb, ctx, undefined, undefined, undefined, withTeam);
        return qb.orderBy();
    }

    // The read form of visibleIds: the reporting team's orders count as visible.
    readableIds(ctx: RequestContext, orderIds: ID[]): Promise<Set<string>> {
        return this.visibleIds(ctx, orderIds, true);
    }

    async visibleIds(ctx: RequestContext, orderIds: ID[], withTeam = false): Promise<Set<string>> {
        if (orderIds.length === 0) return new Set();
        const qb = await this.buildVisibleOrdersQuery(
            ctx,
            undefined,
            undefined,
            undefined,
            undefined,
            [],
            false,
            withTeam,
        );
        const rows = await getManyBounded(
            qb.andWhere(`${qb.alias}.id IN (:...scopeOrderIds)`, { scopeOrderIds: orderIds }),
            new Set(orderIds.map(String)).size,
        );
        return new Set(rows.map(order => String(order.id)));
    }

    async findVisible(
        ctx: RequestContext,
        options?: OrderListOptions,
        // Manager is a joined Counterparty column, so it can't use generic OrderListOptions.filter.
        managerId?: string,
        // OrderFilterParameter exposes no customerId filter (only a customerLastName contains match).
        customerId?: string,
        // Must be server-side: company name, INN and phone live on joined Counterparty/Customer rows.
        // OrderFilterParameter._or can only reach Order's own columns.
        search?: string,
        relations?: string[],
    ): Promise<PaginatedList<Order>> {
        const countOnly = options?.take === 0;
        const qb = await this.buildVisibleOrdersQuery(
            ctx,
            options,
            managerId,
            customerId,
            search,
            relations,
            countOnly,
            true,
        );
        if (countOnly) {
            // All joins left are to-one, so COUNT(*) is exact and needs no COUNT(DISTINCT) sort.
            const counted = await qb
                .orderBy()
                .select('COUNT(*)', 'total')
                .getRawOne<{ total: string }>();
            return { items: [], totalItems: Number(counted?.total ?? 0) };
        }
        return getPageAndCount(qb, options?.take, options?.skip);
    }
}
