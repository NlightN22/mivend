import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, Transaction, UserInputError } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { entityId } from '../entity-id';
import { PartnerScopeService } from '../partner-scope.service';
import { administratorNames } from './administrator-names';
import {
    PartnerBlockService,
    type PartnerBlockDto,
    type PartnerBlockListDto,
} from './partner-block.service';
import { PartnerRiskRuleService } from './partner-risk-rule.service';
import { PartnerRiskService, type PartnerRiskView } from './partner-risk.service';
import { isRiskLevel, type RiskLevel } from './risk-levels';
import type { RiskRuleRow } from './risk-rules';
import { TransactionalConnection } from '@vendure/core';

const READ = CustomPermission.ReadPartners.Permission;
const RISK = CustomPermission.ManagePartnerRisk.Permission;
const SET = CustomPermission.SetPartnerBlock.Permission;
const REMOVE = CustomPermission.RemovePartnerBlock.Permission;

type PartnerRiskDto = Omit<PartnerRiskView, 'events'> & {
    events: Array<
        Omit<PartnerRiskView['events'][number], 'assignUuid'> & { actorName: string | null }
    >;
};

function levelOf(value: string): RiskLevel {
    if (!isRiskLevel(value)) throw new UserInputError('Unknown risk level');
    return value;
}

@Resolver()
export class PartnerRiskResolver {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly risk: PartnerRiskService,
        private readonly blocks: PartnerBlockService,
        private readonly rules: PartnerRiskRuleService,
        private readonly scopes: PartnerScopeService,
    ) {}

    @Query()
    @Allow(READ)
    async partnerRisk(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID },
    ): Promise<PartnerRiskDto> {
        return this.present(ctx, await this.risk.read(ctx, entityId(args.partnerId)));
    }

    @Query()
    @Allow(READ)
    partnerBlocks(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID; take?: number },
    ): Promise<PartnerBlockListDto> {
        return this.blocks.list(ctx, entityId(args.partnerId), args.take);
    }

    @Query()
    @Allow(READ)
    partnerRiskRules(@Ctx() ctx: RequestContext): Promise<RiskRuleRow[]> {
        return this.rules.list(ctx);
    }

    @Mutation()
    @Transaction()
    @Allow(RISK)
    async raisePartnerRisk(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID; level: string; until?: string | null; reason: string },
    ): Promise<PartnerRiskDto> {
        const view = await this.risk.raise(ctx, {
            partnerId: entityId(args.partnerId),
            level: levelOf(args.level),
            until: args.until ?? null,
            reason: args.reason,
        });
        return this.present(ctx, view);
    }

    @Mutation()
    @Transaction()
    @Allow(RISK)
    async lowerPartnerRisk(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID; level: string; reason: string },
    ): Promise<PartnerRiskDto> {
        const view = await this.risk.lower(ctx, {
            partnerId: entityId(args.partnerId),
            level: levelOf(args.level),
            reason: args.reason,
        });
        return this.present(ctx, view);
    }

    @Mutation()
    @Transaction()
    @Allow(RISK)
    async recalculatePartnerRisk(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID },
    ): Promise<PartnerRiskDto> {
        return this.present(ctx, await this.risk.recalculate(ctx, entityId(args.partnerId)));
    }

    @Mutation()
    @Transaction()
    @Allow(SET)
    async setPartnerBlock(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID; reason: string },
    ): Promise<PartnerBlockDto | undefined> {
        const block = await this.blocks.set(ctx, entityId(args.partnerId), args.reason);
        return (await this.blocks.list(ctx, block.partnerId)).items.find(b => b.id === block.id);
    }

    @Mutation()
    @Transaction()
    @Allow(REMOVE)
    async removePartnerBlock(
        @Ctx() ctx: RequestContext,
        @Args() args: { blockId: ID; reason: string },
    ): Promise<PartnerBlockDto | undefined> {
        const block = await this.blocks.remove(ctx, entityId(args.blockId), args.reason);
        return (await this.blocks.list(ctx, block.partnerId)).items.find(b => b.id === block.id);
    }

    @Mutation()
    @Transaction()
    @Allow(RISK)
    async updatePartnerRiskRule(
        @Ctx() ctx: RequestContext,
        @Args() args: { ruleKey: string; value: number },
    ): Promise<RiskRuleRow> {
        await this.scopes.assertWholeCompanyPartners(ctx);
        return this.rules.update(ctx, args.ruleKey, args.value);
    }

    private async present(ctx: RequestContext, view: PartnerRiskView): Promise<PartnerRiskDto> {
        const names = await administratorNames(
            this.connection,
            ctx,
            view.events.map(e => e.actorAdministratorId),
        );
        return {
            ...view,
            events: view.events.map(e => ({
                ...e,
                actorName: e.actorAdministratorId
                    ? (names.get(e.actorAdministratorId) ?? null)
                    : null,
            })),
        };
    }
}
