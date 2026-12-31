import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';

import { ContractEditService } from './contract-edit.service';
import {
    ContractEquipmentBlockService,
    type EquipmentBlock,
} from './contract-equipment-block.service';

@Resolver()
export class ContractEquipmentResolver {
    constructor(
        private readonly edits: ContractEditService,
        private readonly blocks: ContractEquipmentBlockService,
    ) {}

    @Query()
    @Allow(CustomPermission.ReadCounterpartyCredit.Permission)
    async contractEquipmentBlock(
        @Ctx() ctx: RequestContext,
        @Args() args: { contractId: string },
    ): Promise<EquipmentBlock | null> {
        const contract = await this.edits.findVisible(ctx, args.contractId);
        return contract ? ((await this.blocks.forContracts(ctx, [contract]))[0] ?? null) : null;
    }

    @Query()
    @Allow(CustomPermission.ReadCounterpartyCredit.Permission)
    async counterpartyEquipmentBlocks(
        @Ctx() ctx: RequestContext,
        @Args() args: { counterpartyId: string },
    ): Promise<EquipmentBlock[]> {
        const contracts = await this.edits.listForCounterparty(ctx, args.counterpartyId);
        return this.blocks.forContracts(ctx, contracts);
    }
}
