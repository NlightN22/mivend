import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { ContractLimitChangeListService } from './contract-limit-change-list.service';
import type { ContractLimitChangeView } from './contract-limit-change-list.service';
import { ContractLimitChangeService } from './contract-limit-change.service';
import type { ContractLimitChangeInput, LimitChangePlan } from './contract-limit-plan';

const MANAGE = CustomPermission.ManageContracts.Permission;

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
    ): Promise<LimitChangePlan & { valid: boolean }> {
        const plan = await this.changes.preview(ctx, args.input);
        return { ...plan, valid: plan.violations.length === 0 };
    }

    @Query()
    @Allow(MANAGE)
    contractLimitChangeRequests(
        @Ctx() ctx: RequestContext,
        @Args() args: { contractId?: string | null; counterpartyId?: string | null },
    ): Promise<ContractLimitChangeView[]> {
        return this.list.list(ctx, args);
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    async requestContractLimitChange(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: ContractLimitChangeInput },
    ): Promise<ContractLimitChangeView> {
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
            createdAt: saved.createdAt,
            decidedAt: null,
        };
    }
}
