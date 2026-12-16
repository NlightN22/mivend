import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction, UserInputError } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { assertSeesPartners } from '../rebate-identity';
import { RebateVisibilityService } from '../rebate-visibility.service';
import { RebateOverlapService, type OverlapRequestInput } from './rebate-overlap.service';
import { OVERLAP_MODES, type OverlapMode } from './rebate-overlap-policy';
import {
    RebateOverlapError,
    type OverlapDocumentKind,
    type OverlapItem,
} from './rebate-overlap-types';

const READ = CustomPermission.ReadRebate.Permission;
const MANAGE = CustomPermission.ManageRebateAgreement.Permission;

interface RequestArgs {
    input: {
        partnerUuid: string;
        kind: string;
        uuid: string;
        mode: string;
        capPercent?: number | null;
        priority?: string[] | null;
    };
}

const kindOf = (value: string): OverlapDocumentKind => {
    if (value !== 'agreement' && value !== 'program') throw new UserInputError('rebate.INVALID');
    return value;
};

const document = (item: OverlapItem): Record<string, unknown> => ({
    kind: item.kind,
    uuid: item.uuid,
    number: item.number,
    maxAmount: item.maxAmount,
});

async function guarded<T>(work: () => Promise<T>): Promise<T> {
    try {
        return await work();
    } catch (error) {
        if (error instanceof RebateOverlapError) {
            throw new UserInputError(`rebate.OVERLAP_${error.code}`);
        }
        throw error;
    }
}

@Resolver()
export class RebateOverlapResolver {
    constructor(
        private readonly overlaps: RebateOverlapService,
        private readonly visibility: RebateVisibilityService,
    ) {}

    @Query()
    @Allow(READ)
    async rebateOverlapPreview(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerUuid: string; kind: string; uuid: string },
    ): Promise<Record<string, unknown> | null> {
        assertSeesPartners(ctx);
        await this.visibility.assertPartner(ctx, args.partnerUuid);
        try {
            const { items, ...rest } = await this.overlaps.preview(ctx, {
                partnerUuid: args.partnerUuid,
                kind: kindOf(args.kind),
                uuid: args.uuid,
            });
            return { ...rest, documents: items.map(document) };
        } catch (error) {
            if (error instanceof RebateOverlapError && error.code === 'NOT_FOUND') return null;
            return guarded(() => Promise.reject(error));
        }
    }

    @Query()
    @Allow(READ)
    async rebateOverlapsOfPartner(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerUuid: string },
    ): Promise<Array<Record<string, unknown>>> {
        assertSeesPartners(ctx);
        await this.visibility.assertPartner(ctx, args.partnerUuid);
        const rows = await this.overlaps.ofPartner(ctx, args.partnerUuid);
        return rows.map(row => ({ ...row, documents: (row.items as OverlapItem[]).map(document) }));
    }

    @Transaction()
    @Mutation()
    @Allow(MANAGE)
    requestRebateOverlapApproval(
        @Ctx() ctx: RequestContext,
        @Args() args: RequestArgs,
    ): Promise<Record<string, unknown>> {
        assertSeesPartners(ctx);
        const { input } = args;
        return guarded(async () => {
            await this.visibility.assertPartner(ctx, input.partnerUuid);
            const request: OverlapRequestInput = {
                partnerUuid: input.partnerUuid,
                kind: kindOf(input.kind),
                uuid: input.uuid,
                mode: input.mode as OverlapMode,
                capPercent: input.capPercent ?? null,
                priority: input.priority ?? [],
            };
            if (!OVERLAP_MODES.includes(request.mode))
                throw new RebateOverlapError('POLICY_INVALID');
            const uuid = await this.overlaps.request(
                ctx,
                request,
                ctx.activeUserId ? Number(ctx.activeUserId) : null,
            );
            const created = (await this.overlaps.ofPartner(ctx, input.partnerUuid)).find(
                r => r.uuid === uuid,
            );
            return {
                ...created,
                documents: ((created?.items ?? []) as OverlapItem[]).map(document),
            };
        });
    }
}
