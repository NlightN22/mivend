import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { ContractEditService } from './contract-edit.service';
import type { ContractCreateInput, ContractUpdateInput } from './contract-edit-validation';
import { contractStatus, localIsoDay } from './contract-term';
import { ContractSettingsService } from './contract-settings.service';
import type { Contract } from './entities/contract.entity';

function toView(
    contract: Contract,
    today: string,
    expiringDays: number,
    canReadCredit: boolean,
): unknown {
    const credit = canReadCredit
        ? {}
        : {
              creditLimit: null,
              effectiveCreditLimit: null,
              debtDaysLimit: null,
              controlledIndividually: null,
          };
    return {
        ...contract,
        ...credit,
        awaitingErp: contract.erpId === null,
        status: contractStatus(contract, today, expiringDays),
    };
}

// A counterparty's contracts are a small bounded set, so the list takes no pagination or filter.
@Resolver()
export class ContractEditResolver {
    constructor(
        private readonly edits: ContractEditService,
        private readonly settings: ContractSettingsService,
    ) {}

    private async view(ctx: RequestContext, contract: Contract): Promise<unknown> {
        const canReadCredit = ctx.userHasPermissions([
            CustomPermission.ReadCounterpartyCredit.Permission,
        ]);
        return toView(
            contract,
            localIsoDay(),
            await this.settings.expiringDays(ctx),
            canReadCredit,
        );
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
        const contract = await this.edits.findVisible(ctx, args.id);
        return contract ? this.view(ctx, contract) : null;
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
