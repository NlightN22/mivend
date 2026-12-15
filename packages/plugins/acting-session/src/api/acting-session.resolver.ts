import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, Permission, RequestContext, Transaction } from '@vendure/core';

import { OrderReadinessService } from '../order-readiness.service';
import type { OrderReadiness } from '../order-readiness.service';
import { ActingSessionService } from '../acting-session.service';
import type { ActingSessionToken, ActingTicketStart } from '../acting-session.types';

@Resolver()
export class ActingSessionAdminResolver {
    constructor(
        private actingSessions: ActingSessionService,
        private readiness: OrderReadinessService,
    ) {}

    @Query()
    @Allow(Permission.CreateOrder)
    orderReadiness(
        @Ctx() ctx: RequestContext,
        @Args() args: { counterpartyId: string; tradingPointId?: string | null },
    ): Promise<OrderReadiness> {
        return this.readiness.read(ctx, String(args.counterpartyId), args.tradingPointId ?? null);
    }

    @Transaction()
    @Mutation()
    @Allow(Permission.CreateOrder)
    startActingSession(
        @Ctx() ctx: RequestContext,
        @Args() args: { counterpartyId: string; tradingPointId?: string | null },
    ): Promise<ActingTicketStart> {
        return this.actingSessions.start(
            ctx,
            String(args.counterpartyId),
            args.tradingPointId ?? null,
        );
    }
}

@Resolver()
export class ActingSessionShopResolver {
    constructor(private actingSessions: ActingSessionService) {}

    @Transaction()
    @Mutation()
    @Allow(Permission.Public)
    exchangeActingTicket(
        @Ctx() ctx: RequestContext,
        @Args() args: { ticket: string },
    ): Promise<ActingSessionToken> {
        return this.actingSessions.exchange(ctx, args.ticket);
    }

    @Transaction()
    @Mutation()
    @Allow(Permission.Authenticated)
    finishActingSession(@Ctx() ctx: RequestContext): Promise<boolean> {
        return this.actingSessions.finish(ctx);
    }
}
