import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ID, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { entityId } from './entity-id';
import { ProductConflictsService } from './product/product-conflicts.service';
import type {
    ProductConflictDto,
    ProductRuleInput,
    ProductRulesPreviewDto,
    TerritoryProductRuleDto,
} from './product/product-rule-types';
import { ManufacturerLookupService, type BrandDto } from './product/manufacturer-lookup.service';
import type { ProductListItemDto } from './product/product-list-preview.service';
import { ProductRulesService } from './product/product-rules.service';
import { toRuleInputs, type RuleInputArgs } from './product/product-rule-args';

const READ = CustomPermission.ReadTerritories.Permission;
const EDIT = CustomPermission.EditTerritories.Permission;

@Resolver()
export class TerritoryProductResolver {
    constructor(
        private readonly rules: ProductRulesService,
        private readonly conflicts: ProductConflictsService,
        private readonly brands: ManufacturerLookupService,
    ) {}

    @Query()
    @Allow(READ)
    territoryProductRules(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID; includeClosed?: boolean },
    ): Promise<TerritoryProductRuleDto[]> {
        return this.rules.list(ctx, entityId(args.territoryId), args.includeClosed === true);
    }

    @Query()
    @Allow(EDIT)
    previewTerritoryProductRules(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID; rules: RuleInputArgs[]; validFrom?: string },
    ): Promise<ProductRulesPreviewDto> {
        return this.rules.preview(
            ctx,
            entityId(args.territoryId),
            toRuleInputs(args.rules),
            args.validFrom,
        );
    }

    @Query()
    @Allow(READ)
    manufacturers(
        @Ctx() ctx: RequestContext,
        @Args() args: { search?: string; ids?: ID[]; take?: number },
    ): Promise<BrandDto[]> {
        return this.brands.list(ctx, args);
    }

    @Query()
    @Allow(EDIT)
    previewTerritoryProductList(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            territoryId: ID;
            rules: RuleInputArgs[];
            validFrom?: string;
            search?: string;
            skip?: number;
            take?: number;
        },
    ): Promise<{ items: ProductListItemDto[]; totalItems: number }> {
        return this.rules.previewList(
            ctx,
            entityId(args.territoryId),
            toRuleInputs(args.rules),
            args,
        );
    }

    @Query()
    @Allow(READ)
    territoryProductConflicts(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID },
    ): Promise<{ items: ProductConflictDto[]; totalItems: number }> {
        return this.conflicts.list(ctx, entityId(args.territoryId));
    }

    @Mutation()
    @Transaction()
    @Allow(EDIT)
    setTerritoryProductRules(
        @Ctx() ctx: RequestContext,
        @Args() args: { territoryId: ID; rules: RuleInputArgs[]; validFrom?: string },
    ): Promise<TerritoryProductRuleDto[]> {
        const inputs: ProductRuleInput[] = toRuleInputs(args.rules);
        return this.rules.set(ctx, entityId(args.territoryId), inputs, args.validFrom);
    }
}
