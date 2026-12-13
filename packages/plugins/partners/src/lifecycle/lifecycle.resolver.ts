import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { entityId } from '../entity-id';
import { PartnerScopeService } from '../partner-scope.service';
import { LifecycleMethodService } from './lifecycle-method.service';
import { LifecycleReadService } from './lifecycle-read.service';
import type { LifecycleRecordDto, LifecycleStateDto } from './lifecycle-read.service';
import { LifecycleRecordService } from './lifecycle-record.service';
import type { LifecycleRecordInput } from './lifecycle-record.service';
import { LifecycleRefreshService } from './lifecycle-refresh.service';
import type { RefreshResult } from './lifecycle-refresh.service';

const READ = CustomPermission.ReadPartners.Permission;
const EDIT = CustomPermission.EditPartners.Permission;
const STRUCTURE = CustomPermission.ManagePartnerStructure.Permission;

@Resolver()
export class LifecycleResolver {
    constructor(
        private readonly reads: LifecycleReadService,
        private readonly records: LifecycleRecordService,
        private readonly refresh: LifecycleRefreshService,
        private readonly methods: LifecycleMethodService,
        private readonly scopes: PartnerScopeService,
    ) {}

    @Query()
    @Allow(READ)
    partnerLifecycleStates(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerIds: ID[] },
    ): Promise<LifecycleStateDto[]> {
        return this.reads.states(ctx, args.partnerIds.map(entityId));
    }

    @Query()
    @Allow(READ)
    partnerLifecycleTransitions(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: ID; take?: number; skip?: number },
    ): ReturnType<LifecycleReadService['transitions']> {
        return this.reads.transitions(ctx, entityId(args.partnerId), args);
    }

    @Query()
    @Allow(READ)
    partnerLifecycleReasons(
        @Ctx() ctx: RequestContext,
    ): ReturnType<LifecycleReadService['reasons']> {
        return this.reads.reasons(ctx);
    }

    @Query()
    @Allow(READ)
    async partnerLifecycleMethods(@Ctx() ctx: RequestContext): Promise<unknown[]> {
        return this.methods.list(ctx);
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    recordPartnerLifecycle(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: Omit<LifecycleRecordInput, 'transitionId'> & { transitionId: ID } },
    ): Promise<LifecycleRecordDto> {
        return this.records.record(ctx, {
            ...args.input,
            transitionId: entityId(args.input.transitionId),
        });
    }

    @Mutation()
    @Allow(STRUCTURE)
    async refreshPartnerLifecycle(@Ctx() ctx: RequestContext): Promise<RefreshResult> {
        await this.scopes.assertWholeCompany(ctx);
        return this.refresh.run(ctx);
    }
}
