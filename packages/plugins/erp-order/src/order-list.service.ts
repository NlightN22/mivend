import { Injectable } from '@nestjs/common';
import { clampSkip, clampTake } from 'shared';
import {
    Order,
    PaginatedList,
    RequestContext,
    TransactionalConnection,
    UserInputError,
} from '@vendure/core';
import { In, type SelectQueryBuilder } from 'typeorm';
import { Counterparty } from '@mivend/plugin-counterparty';

import {
    applyOrderListFilter,
    applyOrderListSort,
    orderListFilterClause,
    type OrderListFilter,
    type OrderListInput,
} from './order-list-query';
import { orderCounterpartyJoinSql } from './order-counterparty-join';
import { joinOrderTradingPoint } from './order-trading-point-join';
import { OrderVisibilityService } from './order-visibility.service';

const MAX_COUNT_FILTERS = 20;

// Only what the manager list shows; the full order row carries every ERP custom field and is wide.
const LIST_ORDER_COLUMNS = [
    'id',
    'code',
    'state',
    'currencyCode',
    'createdAt',
    'orderPlacedAt',
    'subTotalWithTax',
    'shippingWithTax',
    'customFields.reservationState',
    'customFields.reservationFailureReason',
    'customFields.erpStatus',
    'customFields.hasCheckFindings',
    'customFields.placedByAdministratorId',
].map(column => `order.${column}`);
const LIST_CUSTOMER_COLUMNS = ['id', 'firstName', 'lastName'].map(column => `customer.${column}`);

export interface OrderCountFilter {
    key: string;
    filter?: OrderListFilter | null;
}

@Injectable()
export class OrderListService {
    constructor(
        private connection: TransactionalConnection,
        private orderVisibilityService: OrderVisibilityService,
    ) {}

    // Same visibility as findVisible, filtered and sorted by the shared list engine.
    async findVisible(
        ctx: RequestContext,
        list: OrderListInput = {},
        managerId?: string,
        customerId?: string,
        search?: string,
        withLines = false,
    ): Promise<PaginatedList<Order>> {
        const take = clampTake(list.take);
        const repo = this.connection.getRepository(ctx, Order);
        const qb = await this.scopedQuery(ctx, managerId, customerId, search);
        applyOrderListFilter(qb, list.filter);

        // Joins are to-one: COUNT(*) is exact, and unlike getCount()'s COUNT(DISTINCT id) needs no sort.
        const counted = await qb.clone().select('COUNT(*)', 'total').getRawOne<{ total: string }>();
        const totalItems = Number(counted?.total ?? 0);
        if (take === 0) return { items: [], totalItems };
        applyOrderListSort(qb, list.sort);
        // Joins are to-one, so offset/limit is exact; lines and fulfillments load in a second query, only when the request selects them.
        qb.select(LIST_ORDER_COLUMNS).addSelect(LIST_CUSTOMER_COLUMNS);
        const page = await qb.offset(clampSkip(list.skip)).limit(take).getMany();
        if (page.length === 0 || !withLines) {
            return { items: page, totalItems };
        }
        const withRelations = await repo.find({
            where: { id: In(page.map(o => o.id)) },
            relations: ['lines', 'fulfillments'],
        });
        const byId = new Map(withRelations.map(o => [o.id, o]));
        for (const order of page) {
            order.lines = byId.get(order.id)?.lines ?? [];
            order.fulfillments = byId.get(order.id)?.fulfillments ?? [];
        }
        return { items: page, totalItems };
    }

    // Every filter's count in one scan: the scope is applied once, each count is COUNT(*) FILTER.
    async countFilters(
        ctx: RequestContext,
        filters: OrderCountFilter[],
        managerId?: string,
        customerId?: string,
        search?: string,
    ): Promise<Array<{ key: string; count: number }>> {
        if (filters.length === 0) return [];
        if (filters.length > MAX_COUNT_FILTERS) {
            throw new UserInputError(`At most ${MAX_COUNT_FILTERS} counts per request`);
        }
        const qb = await this.scopedQuery(ctx, managerId, customerId, search);
        const params: Record<string, unknown> = {};
        filters.forEach((entry, i) => {
            const clause = orderListFilterClause(entry.filter ?? undefined, `olc${i}_`);
            const expression = `COUNT(*)${clause ? ` FILTER (WHERE ${clause.sql})` : ''}`;
            if (i === 0) qb.select(expression, 'c0');
            else qb.addSelect(expression, `c${i}`);
            Object.assign(params, clause?.params);
        });
        const row = await qb.setParameters(params).getRawOne<Record<string, string>>();
        return filters.map((entry, i) => ({ key: entry.key, count: Number(row?.[`c${i}`] ?? 0) }));
    }

    private async scopedQuery(
        ctx: RequestContext,
        managerId?: string,
        customerId?: string,
        search?: string,
    ): Promise<SelectQueryBuilder<Order>> {
        const qb = this.connection
            .getRepository(ctx, Order)
            .createQueryBuilder('order')
            .leftJoin('order.customer', 'customer')
            .leftJoin(Counterparty, 'counterparty', orderCounterpartyJoinSql('order'));
        joinOrderTradingPoint(qb, 'order');
        await this.orderVisibilityService.applyVisibility(
            qb,
            ctx,
            managerId,
            customerId,
            search,
            true,
        );
        return qb;
    }
}
