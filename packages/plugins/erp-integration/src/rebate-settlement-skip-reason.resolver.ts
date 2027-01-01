import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Ctx, RequestContext, TransactionalConnection } from '@vendure/core';

import { latestSkipReasons } from './rebate-settlement-skip-reason';

type Card = { uuid: string; status?: string; erpTransferStatus?: string };

// Rides on the card query, so it needs the same right; no right of its own.
@Resolver('RebateSettlementCard')
export class RebateSettlementSkipReasonResolver {
    constructor(private readonly connection: TransactionalConnection) {}

    @ResolveField()
    async outboxSkipReason(
        @Ctx() ctx: RequestContext,
        @Parent() parent: Card,
    ): Promise<string | null> {
        if (parent.status !== 'confirmed' || parent.erpTransferStatus !== 'not_sent') return null;
        const found = await latestSkipReasons(this.connection, ctx, [parent.uuid]);
        return found.get(parent.uuid) ?? null;
    }
}
