import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction, UserInputError } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { RebateRegisterService } from './rebate-register.service';
import { RebateReviewError } from './rebate-review-error';
import { RebateReviewService } from './rebate-review.service';
import { RebateSettlementApprovalService } from './rebate-settlement-approval.service';
import { RebateVisibilityService } from './rebate-visibility.service';
import { RebateSettlementResendService } from './rebate-settlement-resend.service';

const REVIEW = CustomPermission.ReviewRebateSettlement.Permission;

type Card = Record<string, unknown> | null;
interface Target {
    uuid: string;
    revision: number;
}

@Resolver()
export class RebateReviewResolver {
    constructor(
        private readonly review: RebateReviewService,
        private readonly approval: RebateSettlementApprovalService,
        private readonly register: RebateRegisterService,
        private readonly resend: RebateSettlementResendService,
        private readonly visibility: RebateVisibilityService,
    ) {}

    @Transaction()
    @Mutation()
    @Allow(REVIEW)
    submitRebateSettlement(@Ctx() ctx: RequestContext, @Args() args: Target): Promise<Card> {
        return this.run(ctx, args.uuid, () => this.approval.submit(ctx, args.uuid, args.revision));
    }

    @Transaction()
    @Mutation()
    @Allow(REVIEW)
    adjustRebateSettlement(
        @Ctx() ctx: RequestContext,
        @Args() args: Target & { amount: number; reason: string },
    ): Promise<Card> {
        return this.run(ctx, args.uuid, () =>
            this.review.adjust(ctx, args.uuid, args.revision, args.amount, args.reason),
        );
    }

    @Transaction()
    @Mutation()
    @Allow(REVIEW)
    recalculateRebateSettlement(
        @Ctx() ctx: RequestContext,
        @Args() args: Target & { rereadBase?: boolean | null },
    ): Promise<Card> {
        return this.run(ctx, args.uuid, () =>
            this.review.recalculate(ctx, args.uuid, args.revision, args.rereadBase === true),
        );
    }

    @Transaction()
    @Mutation()
    @Allow(REVIEW)
    resendRebateSettlement(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<Card> {
        return this.run(ctx, args.uuid, () => this.resend.resend(ctx, args.uuid));
    }

    private async run(ctx: RequestContext, uuid: string, work: () => Promise<void>): Promise<Card> {
        await this.visibility.assertSettlement(ctx, uuid);
        try {
            await work();
        } catch (error) {
            if (error instanceof RebateReviewError) {
                throw new UserInputError(`rebate.${error.code}`);
            }
            throw error;
        }
        return this.register.settlement(ctx, uuid);
    }
}
