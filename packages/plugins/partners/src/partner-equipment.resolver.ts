import { Args, Query, Resolver } from '@nestjs/graphql';
import { Allow, Ctx, ForbiddenError, RequestContext, TransactionalConnection } from '@vendure/core';
import { CustomPermission } from '@mivend/plugin-access-control';
import { ContractEquipmentBlockService, type EquipmentBlock } from '@mivend/plugin-counterparty';
import { ctxQueryBounded } from 'shared';

import { PartnerReadService } from './partner-read.service';

const COUNTERPARTIES_SQL = `SELECT "counterpartyId"::text AS id FROM partner_counterparty
    WHERE "partnerId" = $1 AND "validTo" IS NULL ORDER BY "counterpartyId"`;

@Resolver()
export class PartnerEquipmentResolver {
    constructor(
        private readonly partners: PartnerReadService,
        private readonly blocks: ContractEquipmentBlockService,
        private readonly connection: TransactionalConnection,
    ) {}

    @Query()
    @Allow(CustomPermission.ReadPartners.Permission)
    async partnerEquipmentBlocks(
        @Ctx() ctx: RequestContext,
        @Args() args: { partnerId: string },
    ): Promise<EquipmentBlock[]> {
        if (!ctx.userHasPermissions([CustomPermission.ReadCounterpartyCredit.Permission]))
            throw new ForbiddenError();
        const partner = await this.partners.get(ctx, Number(args.partnerId));
        if (!partner) return [];
        const rows = await ctxQueryBounded<{ id: string }>(
            this.connection,
            ctx,
            COUNTERPARTIES_SQL,
            [Number(partner.id)],
        );
        return this.blocks.forCounterparties(
            ctx,
            rows.map(r => r.id),
        );
    }
}
