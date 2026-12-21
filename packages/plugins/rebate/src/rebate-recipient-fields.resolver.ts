import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Ctx, RequestContext } from '@vendure/core';

import { Optional } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import { RebatePaymentPort } from './rebate-payment-port';
import { recipientWithoutContract } from './rebate-settlement-recipient';
import { settlementHeldByDebt } from './rebate-settlement-debt';
import {
    RebateRecipientReadService,
    type RebateRecipientView,
} from './rebate-recipient-read.service';

type Owned = { uuid: string };
type View = Promise<RebateRecipientView | null>;

@Resolver('RebateAgreement')
export class RebateAgreementRecipientResolver {
    constructor(private readonly reads: RebateRecipientReadService) {}

    @ResolveField()
    recipient(@Ctx() ctx: RequestContext, @Parent() parent: Owned): View {
        return this.reads.of(ctx, 'agreement', parent.uuid);
    }
}

@Resolver('RebateAgreementRow')
export class RebateAgreementRowRecipientResolver {
    constructor(private readonly reads: RebateRecipientReadService) {}

    @ResolveField()
    recipient(@Ctx() ctx: RequestContext, @Parent() parent: Owned): View {
        return this.reads.of(ctx, 'agreement', parent.uuid);
    }
}

@Resolver('RebateSettlementRow')
export class RebateSettlementRowRecipientResolver {
    constructor(private readonly reads: RebateRecipientReadService) {}

    @ResolveField()
    recipient(@Ctx() ctx: RequestContext, @Parent() parent: Owned): View {
        return this.reads.of(ctx, 'settlement', parent.uuid);
    }
}

const DELIVERED = ['accepted', 'posted'];

@Resolver('RebateSettlementCard')
export class RebateSettlementCardRecipientResolver {
    constructor(
        private readonly reads: RebateRecipientReadService,
        private readonly connection: TransactionalConnection,
        @Optional() private readonly payments?: RebatePaymentPort,
    ) {}

    @ResolveField()
    recipient(@Ctx() ctx: RequestContext, @Parent() parent: Owned): View {
        return this.reads.of(ctx, 'settlement', parent.uuid);
    }

    @ResolveField()
    async sendBlockedReason(
        @Ctx() ctx: RequestContext,
        @Parent() parent: Owned & { erpTransferStatus?: string },
    ): Promise<string | null> {
        if (DELIVERED.includes(parent.erpTransferStatus ?? '')) return null;
        const view = await this.reads.of(ctx, 'settlement', parent.uuid);
        if (view && !view.linked) return 'RECIPIENT_LEFT_PARTNER';
        if (await recipientWithoutContract(this.connection, ctx, parent.uuid)) {
            return 'RECIPIENT_NO_CONTRACT';
        }
        return (await settlementHeldByDebt(this.connection, ctx, this.payments, parent.uuid))
            ? 'OVERDUE_DEBT'
            : null;
    }
}

@Resolver('RebateProgramParticipation')
export class RebateParticipationRecipientResolver {
    constructor(private readonly reads: RebateRecipientReadService) {}

    @ResolveField()
    recipient(@Ctx() ctx: RequestContext, @Parent() parent: Owned): View {
        return this.reads.of(ctx, 'participation', parent.uuid);
    }
}
