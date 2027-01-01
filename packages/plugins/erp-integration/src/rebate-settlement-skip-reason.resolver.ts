import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Ctx, RequestContext, TransactionalConnection } from '@vendure/core';

import { rebateSkipCode } from './rebate-settlement-skip-codes';
import { latestSkipReasons } from './rebate-settlement-skip-reason';

type Card = { uuid: string; status?: string; erpTransferStatus?: string };

// Rides on the card query, so it needs the same right; no right of its own.
@Resolver('RebateSettlementCard')
export class RebateSettlementSkipReasonResolver {
    constructor(private readonly connection: TransactionalConnection) {}

    @ResolveField()
    async outboxSkip(
        @Ctx() ctx: RequestContext,
        @Parent() parent: Card,
    ): Promise<{ code: string | null; text: string } | null> {
        if (parent.status !== 'confirmed' || parent.erpTransferStatus !== 'not_sent') return null;
        const found = await latestSkipReasons(this.connection, ctx, [parent.uuid]);
        const text = found.get(parent.uuid);
        return text ? { code: rebateSkipCode(text), text } : null;
    }
}
