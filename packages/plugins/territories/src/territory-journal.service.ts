import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';
import {
    ChangeJournalService,
    type ChangeJournalFilter,
    type ChangeJournalPage,
} from '@mivend/plugin-change-journal';
import { ctxQueryBounded } from 'shared';

import { TerritoryReadService } from './territory-read.service';

const ID_CEILING = 50_000;

// One journal over the territory, its members and its assignees; the territory scope decides, then the shared journal reads.
@Injectable()
export class TerritoryJournalService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly read: TerritoryReadService,
        private readonly journal: ChangeJournalService,
    ) {}

    async entries(
        ctx: RequestContext,
        territoryId: number,
        page: { skip?: number | null; take?: number | null },
        filter: ChangeJournalFilter | null | undefined,
    ): Promise<ChangeJournalPage> {
        if (!(await this.read.get(ctx, territoryId))) {
            throw new EntityNotFoundError('Territory', territoryId);
        }
        const idsOf = async (table: string): Promise<string[]> =>
            (
                await ctxQueryBounded<{ id: number }>(
                    this.connection,
                    ctx,
                    `SELECT "id" FROM "${table}" WHERE "territoryId" = $1`,
                    [territoryId],
                    ID_CEILING,
                )
            ).map(row => String(row.id));
        const transfers = (
            await ctxQueryBounded<{ id: number }>(
                this.connection,
                ctx,
                `SELECT "id" FROM "territory_transfer_request" WHERE "fromTerritoryId" = $1 OR "toTerritoryId" = $1`,
                [territoryId],
                ID_CEILING,
            )
        ).map(row => String(row.id));
        return this.journal.findForEntities(
            ctx,
            [
                { entityType: 'Territory', entityIds: [String(territoryId)] },
                { entityType: 'TerritoryMember', entityIds: await idsOf('territory_member') },
                {
                    entityType: 'PartnerTerritoryMember',
                    entityIds: await idsOf('partner_territory_member'),
                },
                { entityType: 'TerritoryAssignee', entityIds: await idsOf('territory_assignee') },
                {
                    entityType: 'TerritoryProductRule',
                    entityIds: await idsOf('territory_product_rule'),
                },
                {
                    entityType: 'TerritoryRangeGainApplication',
                    entityIds: await idsOf('territory_range_gain_application'),
                },
                { entityType: 'TerritoryTransferRequest', entityIds: transfers },
            ],
            page,
            filter ?? {},
        );
    }
}
