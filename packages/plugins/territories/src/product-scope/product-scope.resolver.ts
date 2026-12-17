import { Args, Mutation, Query, Resolver, ResolveField } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { TerritoryRefusalError } from '../territory-errors';
import {
    ProductScopeReadService,
    type ProductScopeListOptions,
    type ProductScopeView,
} from './product-scope-read.service';
import { ProductScopeService } from './product-scope.service';
import type { ProductScopeRule, ProductScopeRuleInput } from './product-scope-types';

const READ = CustomPermission.ReadTerritories.Permission;
const EDIT = CustomPermission.EditTerritories.Permission;

const idsOf = (rule: ProductScopeRule): string[] =>
    (rule.kind === 'brand'
        ? rule.filter.manufacturerIds
        : rule.kind === 'category'
          ? rule.filter.collectionIds
          : rule.filter.productIds
    )?.map(String) ?? [];

@Resolver('ProductScopeVersion')
export class ProductScopeVersionResolver {
    @ResolveField()
    rules(parent: {
        rules: ProductScopeRule[];
    }): { exclude: boolean; kind: string; ids: string[] }[] {
        return parent.rules.map(rule => ({
            exclude: rule.exclude,
            kind: rule.kind,
            ids: idsOf(rule),
        }));
    }
}

@Resolver()
export class ProductScopeResolver {
    constructor(
        private readonly service: ProductScopeService,
        private readonly read: ProductScopeReadService,
    ) {}

    @Query()
    @Allow(READ)
    productScopes(
        @Ctx() ctx: RequestContext,
        @Args() args: { options?: ProductScopeListOptions | null },
    ): Promise<{ items: ProductScopeView[]; totalItems: number }> {
        return this.read.list(ctx, args.options ?? {});
    }

    @Query()
    @Allow(READ)
    productScope(
        @Ctx() ctx: RequestContext,
        @Args() args: { uuid: string },
    ): Promise<ProductScopeView | null> {
        return this.read.byUuid(ctx, args.uuid);
    }

    @Transaction()
    @Mutation()
    @Allow(EDIT)
    async createProductScope(
        @Ctx() ctx: RequestContext,
        @Args() args: { name: string },
    ): Promise<ProductScopeView> {
        return this.view(ctx, await this.service.create(ctx, args.name));
    }

    @Transaction()
    @Mutation()
    @Allow(EDIT)
    async saveProductScopeDraft(
        @Ctx() ctx: RequestContext,
        @Args()
        args: { scopeUuid: string; rules?: ProductScopeRuleInput[] | null; note?: string | null },
    ): Promise<ProductScopeView> {
        const uuid = await this.service.saveDraft(
            ctx,
            args.scopeUuid,
            args.rules ?? null,
            args.note ?? null,
        );
        return this.view(ctx, uuid);
    }

    @Transaction()
    @Mutation()
    @Allow(EDIT)
    async publishProductScopeVersion(
        @Ctx() ctx: RequestContext,
        @Args() args: { scopeUuid: string; version: number },
    ): Promise<ProductScopeView> {
        return this.view(ctx, await this.service.publish(ctx, args.scopeUuid, args.version));
    }

    @Transaction()
    @Mutation()
    @Allow(EDIT)
    async retireProductScope(
        @Ctx() ctx: RequestContext,
        @Args() args: { scopeUuid: string },
    ): Promise<ProductScopeView> {
        return this.view(ctx, await this.service.retire(ctx, args.scopeUuid));
    }

    private async view(ctx: RequestContext, uuid: string): Promise<ProductScopeView> {
        const view = await this.read.byUuid(ctx, uuid);
        if (!view) throw new TerritoryRefusalError('productScopeNotFound');
        return view;
    }
}
