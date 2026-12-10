import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { ContractFileReadService } from './contract-file/contract-file-read.service';
import { toGqlFile } from './contract-file/contract-file-view';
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

@Resolver()
export class ContractRenewalResolver {
    constructor(
        private readonly renewal: ContractRenewalService,
        private readonly amendments: ContractAmendmentService,
        private readonly edits: ContractEditService,
        private readonly expiring: ContractExpiringListService,
        private readonly settings: ContractSettingsService,
        private readonly files: ContractFileReadService,
    ) {}

    @Query()
    @Allow(CustomPermission.ReadCounterparty.Permission)
    async contractAmendments(
        @Ctx() ctx: RequestContext,
        @Args() args: { contractId: string },
    ): Promise<unknown[]> {
        const contract = await this.edits.findVisible(ctx, args.contractId);
        if (!contract) return [];
        const [items, files] = await Promise.all([
            this.amendments.listForContract(ctx, contract.id),
            this.files.filesOfAmendments(ctx, contract.id),
        ]);
        return items.map(a => ({ ...a, files: (files.get(String(a.id)) ?? []).map(toGqlFile) }));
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
