import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { entityId } from './entity-id';
import {
    ProductCoverageService,
    type ProductCoverageDto,
} from './product/product-coverage.service';
import { ViolationDetectionService } from './product/violation-detection.service';
import { ViolationReadService, type ProductViolationDto } from './product/violation-read.service';
import { TerritoryScopeService } from './territory-scope.service';
import type { TerritoryListOptions } from './types';

const READ = CustomPermission.ReadTerritories.Permission;
const EDIT = CustomPermission.EditTerritories.Permission;

@Resolver()
export class TerritoryViolationResolver {
    constructor(
        private readonly violations: ViolationReadService,
        private readonly coverage: ProductCoverageService,
        private readonly detection: ViolationDetectionService,
        private readonly scopes: TerritoryScopeService,
    ) {}

    @Query()
    @Allow(READ)
    territoryProductViolations(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: TerritoryListOptions },
    ): Promise<{ items: ProductViolationDto[]; totalItems: number }> {
        return this.violations.list(ctx, args.options);
    }

    @Query()
    @Allow(READ)
    territoryProductCoverage(@Ctx() ctx: RequestContext): Promise<ProductCoverageDto> {
        return this.coverage.summary(ctx);
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    async recheckTerritoryProductCoverage(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID },
    ): Promise<ProductViolationDto[]> {
        const territoryId = entityId(args.territoryId);
        await this.scopes.loadWritable(ctx, territoryId);
        await this.detection.detect(ctx, territoryId);
        const open = await this.violations.list(ctx, {
            filter: { territoryId: { eq: String(territoryId) }, status: { eq: 'open' } },
            take: 100,
        });
        return open.items;
    }
}
