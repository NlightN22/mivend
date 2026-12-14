import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { ContractLimitChangeListService } from './contract-limit-change-list.service';
import type { ContractLimitChangeView } from './contract-limit-change-list.service';
import { ContractLimitChangeService } from './contract-limit-change.service';
import type { ContractLimitChangeInput, LimitChangePlan } from './contract-limit-plan';
import type { UpperLevels } from './contract-limit-upper-levels.service';

const MANAGE = CustomPermission.ManageContracts.Permission;
const CREDIT = CustomPermission.ReadCounterpartyCredit.Permission;

// The figures are credit data: sending or previewing needs the right to see them, the list masks them.
function requireCredit(ctx: RequestContext): void {
    if (!ctx.userHasPermissions([CREDIT])) throw new ForbiddenError();
}

function maskLines(view: ContractLimitChangeView): ContractLimitChangeView {
    return {
        ...view,
        lines: view.lines.map(l => ({
            ...l,
            currentLimit: null,
            requestedLimit: null,
            currentDebtDays: null,
            requestedDebtDays: null,
        })),
        statusReason: view.statusReasonCode === 'CAP_EXCEEDED' ? null : view.statusReason,
        statusReasonFacts:
            view.statusReasonFacts?.map(f => ({ ...f, exceededBy: undefined })) ?? null,
    };
}

@Resolver()
export class ContractLimitChangeResolver {
    constructor(
        private readonly changes: ContractLimitChangeService,
        private readonly list: ContractLimitChangeListService,
    ) {}

    @Query()
    @Allow(MANAGE)
    async contractLimitChangePreview(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: ContractLimitChangeInput },
    ): Promise<LimitChangePlan & { valid: boolean; upperLevels: UpperLevels }> {
        requireCredit(ctx);
        const plan = await this.changes.preview(ctx, args.input);
        return { ...plan, valid: plan.violations.length === 0 };
    }

    @Query()
    @Allow(MANAGE)
    async contractLimitChangeRequests(
        @Ctx() ctx: RequestContext,
        @Args() args: { contractId?: string | null; counterpartyId?: string | null },
    ): Promise<ContractLimitChangeView[]> {
        const rows = await this.list.list(ctx, args);
        return ctx.userHasPermissions([CREDIT]) ? rows : rows.map(maskLines);
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    async requestContractLimitChange(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: ContractLimitChangeInput },
    ): Promise<ContractLimitChangeView> {
        requireCredit(ctx);
        const saved = await this.changes.request(ctx, args.input);
        return {
            id: saved.uuid,
            number: saved.number,
            status: saved.status,
            counterpartyId: String(saved.counterpartyId),
            currency: saved.payload.currency,
            justification: saved.payload.justification,
            lines: saved.payload.lines,
            statusReason: null,
            statusReasonCode: null,
            statusReasonFacts: null,
            createdAt: saved.createdAt,
            decidedAt: null,
        };
    }
}
