import { Args, Mutation, Parent, Query, ResolveField, Resolver } from '@nestjs/graphql';
import { Permission } from '@vendure/common/lib/generated-types';
import { ID } from '@vendure/common/lib/shared-types';
import {
    Allow,
    Ctx,
    ForbiddenError,
    PaginatedList,
    RequestContext,
    Transaction,
} from '@vendure/core';
import { CustomPermission, PriceTypeAccessService } from '@mivend/plugin-access-control';

import { Counterparty } from './entities/counterparty.entity';
import { CounterpartyManagerAssignmentService } from './counterparty-manager-assignment.service';
import { CounterpartyService } from './counterparty.service';
import {
    CounterpartySuggestService,
    type CounterpartyManagerOption,
} from './counterparty-suggest.service';
import { CounterpartyBatchLoaders } from './counterparty-batch-loaders.service';
import { hiddenOnAdmin } from './hidden-on-admin';
import { CounterpartyVersionService } from './counterparty-version.service';
import { CounterpartySortParameter } from './types';
import type { CounterpartyUpsertPayload } from './types';
import type { CounterpartyFilterParameter } from './counterparty-list-query';
import type { CurrentPartnerRef } from './portal-partner.gate';

@Resolver('Customer')
export class CustomerCounterpartyResolver {
    constructor(private loaders: CounterpartyBatchLoaders) {}

    @ResolveField()
    async counterparty(
        @Ctx() ctx: RequestContext,
        @Parent() customer: { id: string },
    ): Promise<Counterparty | null> {
        return this.loaders.forCustomer(ctx, customer.id);
    }
}

// tradingPoints field is resolved by CounterpartyTradingPointResolver in trading-point.resolver.ts

// creditLimit/creditBalance are plain schema fields, so requiresPermission doesn't apply here.
// @Allow() alone doesn't gate @ResolveField in this Vendure version, so check permission in the body.
@Resolver('Counterparty')
export class CounterpartyCreditResolver {
    @ResolveField()
    creditLimit(@Ctx() ctx: RequestContext, @Parent() counterparty: Counterparty): number {
        this.assertCanReadCredit(ctx);
        return counterparty.creditLimit;
    }

    @ResolveField()
    creditBalance(@Ctx() ctx: RequestContext, @Parent() counterparty: Counterparty): number {
        this.assertCanReadCredit(ctx);
        return counterparty.creditBalance;
    }

    private assertCanReadCredit(ctx: RequestContext): void {
        if (!ctx.userHasPermissions([CustomPermission.ReadCounterpartyCredit.Permission])) {
            throw new ForbiddenError();
        }
    }
}

// Null when the viewer may not see this type; the counterparty's own type is shown in its context
// when it is a customer type (never a confidential one).
@Resolver('Counterparty')
export class CounterpartyPriceTypeResolver {
    constructor(private priceTypeAccess: PriceTypeAccessService) {}

    @ResolveField()
    async priceType(
        @Ctx() ctx: RequestContext,
        @Parent() counterparty: Counterparty,
    ): Promise<string | null> {
        const allowed = await this.priceTypeAccess.isCodeAllowed(ctx, counterparty.priceType, {
            contextCodes: [counterparty.priceType],
        });
        return allowed ? counterparty.priceType : null;
    }
}

// Works without the activation feature: reports any existing link (e.g. legacy email-matched Customer),
// otherwise returns null.
@Resolver('Counterparty')
export class CounterpartyCustomerLinkResolver {
    constructor(
        private counterpartyService: CounterpartyService,
        private loaders: CounterpartyBatchLoaders,
    ) {}

    @ResolveField()
    async linkedCustomerId(
        @Ctx() ctx: RequestContext,
        @Parent() counterparty: Counterparty,
    ): Promise<ID | null> {
        if (await hiddenOnAdmin(this.loaders, ctx, counterparty.id)) return null;
        return this.counterpartyService.getLinkedCustomerId(ctx, counterparty.id);
    }

    @ResolveField()
    async innStatus(
        @Ctx() ctx: RequestContext,
        @Parent() counterparty: Counterparty,
    ): Promise<string> {
        return this.counterpartyService.getInnStatus(ctx, counterparty);
    }

    @ResolveField()
    async portalReadiness(
        @Ctx() ctx: RequestContext,
        @Parent() counterparty: Counterparty,
    ): Promise<string> {
        return this.loaders.portalReadiness(ctx, counterparty.id);
    }

    @ResolveField()
    async currentPartner(
        @Ctx() ctx: RequestContext,
        @Parent() counterparty: Counterparty,
    ): Promise<CurrentPartnerRef | null> {
        if (await hiddenOnAdmin(this.loaders, ctx, counterparty.id)) return null;
        return this.loaders.currentPartner(ctx, counterparty.id);
    }

    @ResolveField()
    async hasUnscannedActiveContract(
        @Ctx() ctx: RequestContext,
        @Parent() counterparty: Counterparty,
    ): Promise<boolean> {
        if (await hiddenOnAdmin(this.loaders, ctx, counterparty.id)) return false;
        return this.loaders.hasUnscannedActiveContract(ctx, counterparty.id);
    }

    @ResolveField()
    async portalState(
        @Ctx() ctx: RequestContext,
        @Parent() counterparty: Counterparty,
    ): Promise<string | null> {
        if (await hiddenOnAdmin(this.loaders, ctx, counterparty.id)) return null;
        return this.loaders.portalState(ctx, counterparty.id);
    }
}

// phone and officialEmail show the chosen contact channels; the legacy columns are only a fallback.
@Resolver('Counterparty')
export class CounterpartyChosenContactResolver {
    constructor(private loaders: CounterpartyBatchLoaders) {}

    @ResolveField()
    async phone(
        @Ctx() ctx: RequestContext,
        @Parent() counterparty: Counterparty,
    ): Promise<string | null> {
        return (await this.loaders.chosenContact(ctx, counterparty.id)).phone;
    }

    @ResolveField()
    async officialEmail(
        @Ctx() ctx: RequestContext,
        @Parent() counterparty: Counterparty,
    ): Promise<string | null> {
        return (await this.loaders.chosenContact(ctx, counterparty.id)).email;
    }
}

@Resolver('Counterparty')
export class CounterpartyResolver {
    constructor(
        private counterpartyService: CounterpartyService,
        private managerAssignmentService: CounterpartyManagerAssignmentService,
        private priceTypeAccess: PriceTypeAccessService,
        private versions: CounterpartyVersionService,
        private suggestions: CounterpartySuggestService,
    ) {}

    @Query()
    @Allow(Permission.ReadCustomer, CustomPermission.ReadCounterparty.Permission)
    counterpartyManagerOptions(@Ctx() ctx: RequestContext): Promise<CounterpartyManagerOption[]> {
        return this.suggestions.managerOptions(ctx);
    }

    @Query()
    @Allow(Permission.ReadCustomer, CustomPermission.ReadCounterparty.Permission)
    counterpartyFilterSuggestions(
        @Ctx() ctx: RequestContext,
        @Args() args: { field: string; prefix: string; limit?: number; group?: boolean },
    ): Promise<string[]> {
        return this.suggestions.suggest(ctx, args.field, args.prefix, args.limit, args.group);
    }

    @Query()
    @Allow(Permission.ReadCustomer, CustomPermission.ReadCounterparty.Permission)
    async counterparties(
        @Ctx() ctx: RequestContext,
        @Args()
        args: {
            options?: {
                take?: number;
                skip?: number;
                search?: string;
                ids?: ID[];
                erpIds?: string[];
                status?: string;
                managerId?: ID;
                managerErpId?: string;
                branchId?: string;
                branchUnassigned?: boolean;
                groupLabel?: string;
                unassignedOnly?: boolean;
                myTeam?: boolean;
                innStatus?: string;
                readiness?: string;
                filter?: CounterpartyFilterParameter;
                sort?: CounterpartySortParameter;
            };
        },
    ): Promise<PaginatedList<Counterparty>> {
        return this.counterpartyService.findVisiblePage(ctx, args.options ?? {});
    }

    // Dashboard "Unassigned clients" KPI tile.
    @Query()
    @Allow(Permission.ReadCustomer, CustomPermission.ReadCounterparty.Permission)
    async unassignedCounterpartyCount(@Ctx() ctx: RequestContext): Promise<number> {
        return this.counterpartyService.countUnassigned(ctx);
    }

    // The list is paginated, so a client-side id filter over it would miss entities beyond page one.
    @Query()
    @Allow(Permission.ReadCustomer, CustomPermission.ReadCounterparty.Permission)
    async counterparty(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: string },
    ): Promise<Counterparty | null> {
        return this.counterpartyService.findOneVisible(ctx, args.id, true);
    }

    // Computing credit totals via plain SQL aggregate would bypass the ReadCounterpartyCredit gate.
    // Keep totalCreditBalance/highUsageCount behind ReadCounterpartyCredit, as in the field resolver.
    @Query()
    @Allow(Permission.ReadCustomer, CustomPermission.ReadCounterparty.Permission)
    async counterpartySummary(@Ctx() ctx: RequestContext): Promise<{
        totalCount: number;
        activeCount: number;
        totalCreditBalance: number | null;
        highUsageCount: number | null;
    }> {
        const summary = await this.counterpartyService.getSummary(ctx);
        const canReadCredit = ctx.userHasPermissions([
            CustomPermission.ReadCounterpartyCredit.Permission,
        ]);
        return {
            totalCount: summary.totalCount,
            activeCount: summary.activeCount,
            totalCreditBalance: canReadCredit ? summary.totalCreditBalance : null,
            highUsageCount: canReadCredit ? summary.highUsageCount : null,
        };
    }

    // Membership in this list leaks credit risk even without the numeric fields, so gate the whole query.
    @Query()
    @Allow(Permission.ReadCustomer, CustomPermission.ReadCounterparty.Permission)
    async highUsageCounterparties(
        @Ctx() ctx: RequestContext,
        @Args() args: { limit: number },
    ): Promise<Counterparty[]> {
        if (!ctx.userHasPermissions([CustomPermission.ReadCounterpartyCredit.Permission])) {
            return [];
        }
        return this.counterpartyService.findHighUsage(ctx, args.limit);
    }

    @Transaction()
    @Mutation()
    @Allow(Permission.UpdateCustomer)
    async upsertCounterparty(
        @Ctx() ctx: RequestContext,
        @Args() args: CounterpartyUpsertPayload,
    ): Promise<Counterparty> {
        await this.priceTypeAccess.assertCodeAllowed(ctx, args.priceType);
        const saved = await this.counterpartyService.upsert(ctx, args);
        await this.versions.bump(ctx, saved.id);
        return saved;
    }

    @Transaction()
    @Mutation()
    @Allow(Permission.UpdateCustomer)
    async assignCustomerToCounterparty(
        @Ctx() ctx: RequestContext,
        @Args() args: { customerId: string; erpId: string; role: string },
    ): Promise<boolean> {
        await this.counterpartyService.setCustomerCounterparty(ctx, args.customerId, args.erpId);
        await this.counterpartyService.setCustomerRole(ctx, args.customerId, args.role);
        return true;
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ReassignCounterpartyManager.Permission)
    async reassignCounterpartyManager(
        @Ctx() ctx: RequestContext,
        @Args() args: { counterpartyId: string; administratorId: string },
    ): Promise<Counterparty> {
        return this.managerAssignmentService.reassignManager(
            ctx,
            args.counterpartyId,
            args.administratorId,
        );
    }
}
