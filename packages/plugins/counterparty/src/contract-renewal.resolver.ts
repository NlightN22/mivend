import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { ContractAmendmentService } from './contract-amendment.service';
import { ContractSettingsService } from './contract-settings.service';
import { contractView } from './contract-view';
import { ContractEditService } from './contract-edit.service';
import {
    ContractExpiringListService,
    type ExpiringContractPage,
    type ExpiringListOptions,
} from './contract-expiring-list.service';
import { ContractRenewalService } from './contract-renewal.service';
import type { ContractAmendment } from './entities/contract-amendment.entity';

@Resolver()
export class ContractRenewalResolver {
    constructor(
        private readonly renewal: ContractRenewalService,
        private readonly amendments: ContractAmendmentService,
        private readonly edits: ContractEditService,
        private readonly expiring: ContractExpiringListService,
        private readonly settings: ContractSettingsService,
    ) {}

    @Query()
    @Allow(CustomPermission.ReadCounterparty.Permission)
    async contractAmendments(
        @Ctx() ctx: RequestContext,
        @Args() args: { contractId: string },
    ): Promise<ContractAmendment[]> {
        const contract = await this.edits.findVisible(ctx, args.contractId);
        return contract ? this.amendments.listForContract(ctx, contract.id) : [];
    }

    @Query()
    @Allow(CustomPermission.ManageContracts.Permission)
    contractsExpiring(
        @Ctx() ctx: RequestContext,
        @Args() args: { withinDays?: number | null; options?: ExpiringListOptions },
    ): Promise<ExpiringContractPage> {
        return this.expiring.list(ctx, args.withinDays, args.options ?? {});
    }

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ManageContracts.Permission)
    async renewContract(
        @Ctx() ctx: RequestContext,
        @Args() args: { id: string; termMonths?: number | null; validTo?: string | null },
    ): Promise<unknown> {
        const { contract } = await this.renewal.renew(ctx, args.id, args);
        return contractView(ctx, this.settings, contract);
    }
}
