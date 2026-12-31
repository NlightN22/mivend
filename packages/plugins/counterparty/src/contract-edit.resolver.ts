import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction, TransactionalConnection } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { noAutoRenewalContractTypes, nonCreditContractTypes } from './contract-credit-types';
import { ContractEditService } from './contract-edit.service';
import type { ContractCreateInput, ContractUpdateInput } from './contract-edit-validation';
import { contractView } from './contract-view';
import { ContractSettingsService } from './contract-settings.service';
import type { Contract } from './entities/contract.entity';

// A counterparty's contracts are a small bounded set, so the list takes no pagination or filter.
@Resolver()
export class ContractEditResolver {
    constructor(
        private readonly edits: ContractEditService,
        private readonly settings: ContractSettingsService,
        private readonly connection: TransactionalConnection,
    ) {}

    @Query()
    @Allow(CustomPermission.ReadCounterparty.Permission)
    async nonCreditContractTypes(@Ctx() ctx: RequestContext): Promise<string[]> {
        return [...(await nonCreditContractTypes(this.connection, ctx))];
    }

    @Query()
    @Allow(CustomPermission.ReadCounterparty.Permission)
    async noAutoRenewalContractTypes(@Ctx() ctx: RequestContext): Promise<string[]> {
        return [...(await noAutoRenewalContractTypes(this.connection, ctx))];
    }

    @Query()
    @Allow(CustomPermission.ReadCounterparty.Permission)
    contractDefaultPriceType(
        @Ctx() ctx: RequestContext,
        @Args() args: { counterpartyId: string },
    ): Promise<string | null> {
        return this.edits.defaultPriceType(ctx, args.counterpartyId);
    }

    private view(ctx: RequestContext, contract: Contract): Promise<unknown> {
        return contractView(ctx, this.settings, contract);
    }

    @Query()
    @Allow(CustomPermission.ReadCounterparty.Permission)
    async contracts(
        @Ctx() ctx: RequestContext,
        @Args() args: { counterpartyId: string },
    ): Promise<unknown[]> {
        const rows = await this.edits.listForCounterparty(ctx, args.counterpartyId);
        return Promise.all(rows.map(row => this.view(ctx, row)));
    }

    @Query()
    @Allow(CustomPermission.ReadCounterparty.Permission)
    async contract(@Ctx() ctx: RequestContext, @Args() args: { id: string }): Promise<unknown> {
        const contract = await this.edits.findVisible(ctx, args.id, true);
        return contract ? this.view(ctx, contract) : null;
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ManageContracts.Permission)
    setCounterpartyEdoId(
        @Ctx() ctx: RequestContext,
        @Args() args: { counterpartyId: string; edoId?: string | null },
    ): Promise<unknown> {
        return this.edits.setEdoId(ctx, args.counterpartyId, args.edoId ?? null);
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ManageContracts.Permission)
    async createContract(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: ContractCreateInput },
    ): Promise<unknown> {
        return this.view(ctx, await this.edits.create(ctx, args.input));
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ManageContracts.Permission)
    async updateContract(
        @Ctx() ctx: RequestContext,
        @Args() args: { input: ContractUpdateInput },
    ): Promise<unknown> {
        return this.view(ctx, await this.edits.update(ctx, args.input));
    }
}
