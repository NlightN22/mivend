import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Ctx, RequestContext } from '@vendure/core';
import { seesClientNames } from '@mivend/plugin-access-control';

import type { DiscountRegistryEntry } from './discount-registry-entry.entity';
import type { DiscountGrant } from './discount-grant.entity';

// Terms are readable with the catalogue; whom they name is not.
@Resolver('DiscountRegistryEntry')
export class RegistryClientNamesResolver {
    @ResolveField()
    partnerNames(
        @Ctx() ctx: RequestContext,
        @Parent() entry: DiscountRegistryEntry,
    ): string | null {
        return seesClientNames(ctx) ? (entry.partnerNames ?? null) : null;
    }

    @ResolveField()
    partnerIds(
        @Ctx() ctx: RequestContext,
        @Parent() entry: DiscountRegistryEntry,
    ): string[] | null {
        return seesClientNames(ctx) ? (entry.partnerIds ?? null) : null;
    }
}

@Resolver('DiscountGrant')
export class GrantClientNamesResolver {
    @ResolveField()
    counterparties(
        @Ctx() ctx: RequestContext,
        @Parent() grant: DiscountGrant,
    ): DiscountGrant['counterparties'] {
        return seesClientNames(ctx) ? (grant.counterparties ?? []) : [];
    }
}
