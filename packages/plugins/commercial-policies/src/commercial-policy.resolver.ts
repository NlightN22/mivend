import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { CommercialPolicyError } from './commercial-policy-error';
import {
    CommercialPolicyQueryService,
    type PolicyListOptions,
    type PolicyVersionView,
    type PolicyView,
} from './commercial-policy-query.service';
import { CommercialPolicyService, type SavePolicyInput } from './commercial-policy.service';
import { POLICY_KINDS, type PolicyKind } from './types';

// The commercial settings right: whoever builds rule scopes also sets how rules combine and are limited.
const MANAGE = CustomPermission.ManageCommercialScope.Permission;

const toKind = (value: string): PolicyKind => {
    if (!(POLICY_KINDS as readonly string[]).includes(value)) {
        throw new CommercialPolicyError('INVALID', [{ field: 'kind', code: 'required' }]);
    }
    return value as PolicyKind;
};

const userIdOf = (ctx: RequestContext): number | null =>
    ctx.activeUserId ? Number(ctx.activeUserId) : null;

@Resolver()
export class CommercialPolicyResolver {
    constructor(
        private readonly policies: CommercialPolicyService,
        private readonly queries: CommercialPolicyQueryService,
    ) {}

    @Query()
    @Allow(MANAGE)
    commercialPolicyVersions(
        @Ctx() ctx: RequestContext,
        @Args() args: { kind: string; options?: PolicyListOptions | null },
    ): Promise<{ items: PolicyVersionView[]; totalItems: number }> {
        return this.queries.list(ctx, toKind(args.kind), args.options ?? {});
    }

    @Query()
    @Allow(MANAGE)
    commercialPolicy(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<PolicyView | null> {
        return this.queries.byUuid(ctx, args.uuid);
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    async saveCommercialPolicyDraft(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: SavePolicyInput },
    ): Promise<PolicyView> {
        const input = { ...args.input, kind: toKind(args.input.kind) };
        return this.view(ctx, await this.policies.saveDraft(ctx, input, userIdOf(ctx)));
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    async publishCommercialPolicy(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string; expectedRevision: number },
    ): Promise<PolicyView> {
        const { uuid, expectedRevision } = args;
        return this.view(
            ctx,
            await this.policies.publish(ctx, uuid, expectedRevision, userIdOf(ctx)),
        );
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    async retireCommercialPolicy(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<PolicyView> {
        return this.view(ctx, await this.policies.retire(ctx, args.uuid, userIdOf(ctx)));
    }

    private async view(ctx: RequestContext, uuid: string): Promise<PolicyView> {
        return (await this.queries.byUuid(ctx, uuid))!;
    }
}
