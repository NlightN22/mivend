import { Parent, ResolveField, Resolver } from '@nestjs/graphql';
import { Ctx, RequestContext } from '@vendure/core';
import type { CounterpartyPartnerRef } from '@mivend/plugin-partners';

import { PartnerRefLoader } from './partner-ref.loader';

interface CounterpartyRow {
    counterpartyId?: string | number | null;
    id?: string | number;
}

@Resolver('UnassignedCounterparty')
export class UnassignedPartnerResolver {
    constructor(private readonly loader: PartnerRefLoader) {}

    @ResolveField()
    partner(
        @Ctx() ctx: RequestContext,
        @Parent() row: CounterpartyRow,
    ): Promise<CounterpartyPartnerRef | null> {
        return this.loader.load(ctx, row.id ?? null);
    }
}

@Resolver('TerritoryProductViolation')
export class ViolationPartnerResolver {
    constructor(private readonly loader: PartnerRefLoader) {}

    @ResolveField()
    partner(
        @Ctx() ctx: RequestContext,
        @Parent() row: CounterpartyRow,
    ): Promise<CounterpartyPartnerRef | null> {
        return this.loader.load(ctx, row.counterpartyId ?? null);
    }
}

@Resolver('ProductUncoveredCustomer')
export class UncoveredPartnerResolver {
    constructor(private readonly loader: PartnerRefLoader) {}

    @ResolveField()
    partner(
        @Ctx() ctx: RequestContext,
        @Parent() row: CounterpartyRow,
    ): Promise<CounterpartyPartnerRef | null> {
        return this.loader.load(ctx, row.counterpartyId ?? null);
    }
}

@Resolver('TerritoryProductTransferCustomer')
export class TransferCustomerPartnerResolver {
    constructor(private readonly loader: PartnerRefLoader) {}

    @ResolveField()
    partner(
        @Ctx() ctx: RequestContext,
        @Parent() row: CounterpartyRow,
    ): Promise<CounterpartyPartnerRef | null> {
        return this.loader.load(ctx, row.counterpartyId ?? null);
    }
}

@Resolver('TerritoryProductConflict')
export class ConflictPartnerResolver {
    constructor(private readonly loader: PartnerRefLoader) {}

    @ResolveField()
    partner(
        @Ctx() ctx: RequestContext,
        @Parent() row: CounterpartyRow,
    ): Promise<CounterpartyPartnerRef | null> {
        return this.loader.load(ctx, row.counterpartyId ?? null);
    }
}
