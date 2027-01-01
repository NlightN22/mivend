import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, RequestContext, Transaction } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { gql } from 'graphql-tag';

import { EquipmentSettlementWithdrawService } from './equipment-settlement-withdraw.service';

export const equipmentSettlementWithdrawSchema = gql`
    extend type Mutation {
        "Withdraws a settlement act that waits for approval and was not sent to the approvals service yet; needs ManageContracts."
        withdrawEquipmentSettlementAct(actUuid: String!): Boolean!
    }
`;

@Resolver()
export class EquipmentSettlementWithdrawResolver {
    constructor(private readonly withdrawal: EquipmentSettlementWithdrawService) {}

    @Transaction()
    @Mutation()
    @Allow(CustomPermission.ManageContracts.Permission)
    withdrawEquipmentSettlementAct(
        @Ctx() ctx: RequestContext,
        @Args() args: { actUuid: string },
    ): Promise<boolean> {
        return this.withdrawal.withdraw(ctx, args.actUuid);
    }
}
