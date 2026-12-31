import { Args, Mutation, Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { ID } from '@vendure/common/lib/shared-types';
import {
    Allow,
    Ctx,
    EntityNotFoundError,
    Order,
    RequestContext,
    Transaction,
    TransactionalConnection,
} from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { OrderErpTraceEntry } from './entities/order-erp-trace-entry.entity';
import { OrderErpTraceService } from './order-erp-trace.service';
import { OrderVisibilityService } from './order-visibility.service';
import { administratorIdOf, administratorNamesById } from './administrator-lookup';

interface TraceView {
    uuid: string;
    kind: string;
    occurredAt: Date;
    statusCode: string | null;
    posted: boolean | null;
    cancelledLines: number | null;
    totalLines: number | null;
    dismissedAt: Date | null;
    dismissedByName: string | null;
}

// Staff only, reachable through an order the caller may read; the order's own state is never changed here.
@Resolver('Order')
export class AdminOrderErpTraceResolver {
    constructor(
        private trace: OrderErpTraceService,
        private visibility: OrderVisibilityService,
        private connection: TransactionalConnection,
    ) {}

    @ResolveField()
    async erpTrace(@Ctx() ctx: RequestContext, @Parent() order: Order): Promise<TraceView[]> {
        const entries = await this.trace.list(ctx, order.id);
        const names = await administratorNamesById(
            this.connection,
            ctx,
            entries.flatMap(e =>
                e.dismissedByAdministratorId ? [e.dismissedByAdministratorId] : [],
            ),
        );
        return entries.map(e => view(e, names));
    }

    @ResolveField()
    async erpRestoredNoteActive(
        @Ctx() ctx: RequestContext,
        @Parent() order: Order,
    ): Promise<boolean> {
        return OrderErpTraceService.noteActive(await this.trace.list(ctx, order.id));
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ConfirmOrder.Permission)
    async dismissErpRestoredNote(
        @Ctx() ctx: RequestContext,
        @Args() args: { orderId: ID },
    ): Promise<boolean> {
        const qb = await this.visibility.buildVisibleOrdersQuery(ctx);
        const order = await qb
            .andWhere(`${qb.alias}.id = :orderId`, { orderId: args.orderId })
            .getOne();
        if (!order) throw new EntityNotFoundError('Order', String(args.orderId));
        const administratorId = await administratorIdOf(this.connection, ctx);
        if (administratorId === null)
            throw new EntityNotFoundError('Administrator', String(ctx.activeUserId));
        return this.trace.dismiss(ctx, order.id, administratorId);
    }
}

function view(e: OrderErpTraceEntry, names: Map<number, string>): TraceView {
    const facts = (e.facts ?? {}) as Record<string, unknown>;
    return {
        uuid: e.uuid,
        kind: e.kind,
        occurredAt: e.occurredAt,
        statusCode: typeof facts.statusCode === 'string' ? facts.statusCode : null,
        posted: typeof facts.posted === 'boolean' ? facts.posted : null,
        cancelledLines: typeof facts.cancelledLines === 'number' ? facts.cancelledLines : null,
        totalLines: typeof facts.totalLines === 'number' ? facts.totalLines : null,
        dismissedAt: e.dismissedAt,
        dismissedByName:
            e.dismissedByAdministratorId === null
                ? null
                : (names.get(e.dismissedByAdministratorId) ?? null),
    };
}
