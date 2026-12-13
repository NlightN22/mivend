import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import {
    PartnerCreditChangeListService,
    toPartnerCreditChangeView,
} from './partner-credit-change-list.service';
import type { PartnerCreditChangeView } from './partner-credit-change-list.service';
import { PartnerCreditChangeService } from './partner-credit-change.service';
import type { PartnerCreditChangeInput, PartnerCreditPlan } from './partner-credit-plan';

const EDIT = CustomPermission.EditPartners.Permission;
const READ = CustomPermission.ReadPartners.Permission;
const CREDIT = CustomPermission.ReadCounterpartyCredit.Permission;

function requireCredit(ctx: RequestContext): void {
    if (!ctx.userHasPermissions([CREDIT])) throw new ForbiddenError();
}

// The figures are credit data: sending or previewing needs the right to see them, the list masks them.
function mask(view: PartnerCreditChangeView): PartnerCreditChangeView {
    const hidden =
        view.statusReasonCode === 'CAP_EXCEEDED' || view.statusReasonCode === 'BASELINE_CHANGED';
    return {
        ...view,
        currentAmount: null,
        requestedAmount: null,
        currentTermDays: null,
        requestedTermDays: null,
        statusReason: hidden ? null : view.statusReason,
        statusReasonFacts:
            view.statusReasonFacts?.map(f => ({ ...f, exceededBy: undefined })) ?? null,
    };
}

@Resolver()
export class PartnerCreditChangeResolver {
    constructor(
        private readonly changes: PartnerCreditChangeService,
        private readonly list: PartnerCreditChangeListService,
    ) {}

    @Query()
    @Allow(EDIT)
    async partnerCreditChangePreview(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: PartnerCreditChangeInput },
    ): Promise<PartnerCreditPlan & { valid: boolean }> {
        requireCredit(ctx);
        const plan = await this.changes.preview(ctx, args.input);
        return { ...plan, valid: plan.violations.length === 0 };
    }

    @Query()
    @Allow(READ)
    async partnerCreditChangeRequests(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: string },
    ): Promise<PartnerCreditChangeView[]> {
        const rows = await this.list.list(ctx, args.partnerId);
        return ctx.userHasPermissions([CREDIT]) ? rows : rows.map(mask);
    }

    @Transaction()
    @Mutation()
    @Allow(EDIT)
    async requestPartnerCreditChange(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: PartnerCreditChangeInput },
    ): Promise<PartnerCreditChangeView> {
        requireCredit(ctx);
        return toPartnerCreditChangeView(await this.changes.request(ctx, args.input));
    }
}
