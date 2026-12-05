import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { toRuleInputs, type RuleInputArgs } from 'shared';

import { entityId } from './entity-id';
import { ProductTransferService } from './product/product-transfer.service';
import type {
    ProductTransferInput,
    ProductTransferPreviewDto,
} from './product/product-transfer-types';
import { TerritoryTransferReadService } from './territory-transfer-read.service';
import { TerritoryTransferTargetsService } from './territory-transfer-targets.service';
import { TerritoryTransferService } from './territory-transfer.service';
import type {
    CreateTransferInput,
    TransferListOptions,
    TransferPreviewDto,
    TransferRequestDto,
    TransferTargetDto,
    TransferTargetOptions,
} from './transfer-types';

const READ = CustomPermission.ReadTerritories.Permission;
const EDIT = CustomPermission.EditTerritories.Permission;

interface ProductTransferArgs {
    fromTerritoryId: string;
    toTerritoryId: string;
    selection: RuleInputArgs['filter'][];
}

const toProductInput = (args: ProductTransferArgs): ProductTransferInput => ({
    fromTerritoryId: args.fromTerritoryId,
    toTerritoryId: args.toTerritoryId,
    selection: toRuleInputs(args.selection.map(filter => ({ exclude: false, filter }))).map(
        r => r.filter,
    ),
});

@Resolver()
export class TerritoryTransferResolver {
    constructor(
        private readonly transfers: TerritoryTransferService,
        private readonly read: TerritoryTransferReadService,
        private readonly targets: TerritoryTransferTargetsService,
        private readonly products: ProductTransferService,
    ) {}

    @Query()
    @Allow(READ)
    territoryTransferRequests(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID; options?: TransferListOptions },
    ): Promise<{ items: TransferRequestDto[]; totalItems: number }> {
        return this.read.list(ctx, entityId(args.territoryId), args.options);
    }

    @Query()
    @Allow(EDIT)
    territoryTransferTargets(
        @Ctx() ctx: RequestContext,
        @Args()
        args: { channelId: ID; options?: TransferTargetOptions },
    ): Promise<{ items: TransferTargetDto[]; totalItems: number }> {
        return this.targets.list(ctx, entityId(args.channelId), args.options);
    }

    @Query()
    @Allow(EDIT)
    territoryTransferPreview(
        @Ctx() ctx: RequestContext,
        @Args() args: { fromTerritoryId: ID; toTerritoryId: ID },
    ): Promise<TransferPreviewDto> {
        return this.transfers.preview(
            ctx,
            entityId(args.fromTerritoryId),
            entityId(args.toTerritoryId),
        );
    }

    @Query()
    @Allow(EDIT)
    territoryProductTransferPreview(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: ProductTransferArgs },
    ): Promise<ProductTransferPreviewDto> {
        return this.products.preview(ctx, toProductInput(args.input));
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async createTerritoryProductTransferRequest(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: ProductTransferArgs & { reason: string } },
    ): Promise<TransferRequestDto> {
        const input = { ...toProductInput(args.input), reason: args.input.reason };
        const row = await this.products.create(ctx, input);
        return this.read.get(ctx, String(row.id));
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async createTerritoryTransferRequest(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: CreateTransferInput },
    ): Promise<TransferRequestDto> {
        const row = await this.transfers.create(ctx, args.input);
        return this.read.get(ctx, String(row.id));
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async submitTerritoryTransferRequest(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID },
    ): Promise<TransferRequestDto> {
        const row = await this.transfers.submit(ctx, entityId(args.id));
        return this.read.get(ctx, String(row.id));
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async cancelTerritoryTransferRequest(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: ID },
    ): Promise<TransferRequestDto> {
        const row = await this.transfers.cancel(ctx, entityId(args.id));
        return this.read.get(ctx, String(row.id));
    }
}
