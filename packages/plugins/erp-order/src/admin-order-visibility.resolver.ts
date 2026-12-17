import { Args, Info, Query, Resolver } from '@nestjs/graphql';
import type { GraphQLResolveInfo } from 'graphql';
import {
    Allow,
    Ctx,
    Order,
    PaginatedList,
    Permission,
    RequestContext,
    UserInputError,
} from '@vendure/core';
import { OrderListOptions } from '@vendure/common/lib/generated-types';

import { OrderListService, type OrderCountFilter } from './order-list.service';
import type { OrderListInput } from './order-list-query';
import { OrderVisibilityService } from './order-visibility.service';
import { selectsAny } from './selects-any';

const ORDER_TO_MANY_FIELDS = ['lines', 'fulfillments', 'totalQuantity'];

@Resolver()
export class AdminOrderVisibilityResolver {
    constructor(
        private orderVisibilityService: OrderVisibilityService,
        private orderListService: OrderListService,
    ) {}

    // Built-in Vendure `orders` query returns all company orders regardless of caller role;
    // not safe to expose in the manager portal, so this scoped query replaces it.
    @Query()
    @Allow(Permission.ReadOrder)
    async visibleOrders(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            options?: OrderListOptions;
            managerId?: string;
            customerId?: string;
            search?: string;
            list?: OrderListInput;
        },
        @Info() info: GraphQLResolveInfo,
    ): Promise<PaginatedList<Order>> {
        if (args.list) {
            if (args.options) throw new UserInputError('Pass either options or list');
            return this.orderListService.findVisible(
                ctx,
                args.list,
                args.managerId,
                args.customerId,
                args.search,
                selectsAny(info, ORDER_TO_MANY_FIELDS),
            );
        }
        return this.orderVisibilityService.findVisible(
            ctx,
            args.options,
            args.managerId,
            args.customerId,
            args.search,
        );
    }

    @Query()
    @Allow(Permission.ReadOrder)
    async visibleOrdersCounts(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            filters: OrderCountFilter[];
            managerId?: string;
            customerId?: string;
            search?: string;
        },
    ): Promise<Array<{ key: string; count: number }>> {
        return this.orderListService.countFilters(
            ctx,
            args.filters,
            args.managerId,
            args.customerId,
            args.search,
        );
    }
}
