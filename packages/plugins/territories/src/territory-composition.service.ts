import { Injectable } from '@nestjs/common';
import { EntityNotFoundError, RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded, withAggregateLock } from 'shared';

import { Territory } from './entities/territory.entity';
import { derivedMembershipSql } from './partner-territory/derived-membership-sql';
import { channelLockKey } from './territory-member.service';
import { TerritoryReadService } from './territory-read.service';
import { assigneeLockKey } from './territory-write.service';
import type { TerritoryCompositionDto, TerritoryDto } from './types';

export const MAX_COMPOSITION_MEMBERS = 50_000;

// The territory as a plan freezes it: the assignee and the members valid on one day, read under the writers' locks.
@Injectable()
export class TerritoryCompositionService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly read: TerritoryReadService,
    ) {}

    // Not filtered by the caller's territory visibility: the plan access check of the caller decides.
    async on(
        ctx: RequestContext,
        territoryId: number,
        day: string,
        // Customers who were members on some day from here to `day` are members too: a plan keeps who left mid-period.
        since = day,
    ): Promise<TerritoryCompositionDto> {
        const territory = await this.read.getUnscoped(ctx, territoryId);
        if (!territory) throw new EntityNotFoundError('Territory', territoryId);
        return withAggregateLock(
            this.connection,
            ctx,
            channelLockKey(Number(territory.channelId)),
            txCtx =>
                withAggregateLock(
                    this.connection,
                    txCtx,
                    assigneeLockKey(territoryId),
                    async inner => {
                        if (
                            !(await this.connection
                                .getRepository(inner, Territory)
                                .existsBy({ id: territoryId }))
                        ) {
                            throw new EntityNotFoundError('Territory', territoryId);
                        }
                        return this.readOn(inner, territory, day, since);
                    },
                ),
        );
    }

    private async readOn(
        ctx: RequestContext,
        territory: TerritoryDto,
        day: string,
        since: string,
    ): Promise<TerritoryCompositionDto> {
        const territoryId = Number(territory.id);
        const assignees = await ctxQueryBounded<{ administratorId: string }>(
            this.connection,
            ctx,
            `SELECT "administratorId" FROM "territory_assignee"
             WHERE "territoryId" = $1 AND "validFrom" <= $2 AND ("validTo" IS NULL OR "validTo" > $2)`,
            [territoryId, day],
            2,
        );
        const members = await ctxQueryBounded<{ erpId: string }>(
            this.connection,
            ctx,
            `SELECT DISTINCT c."erpId" FROM (${derivedMembershipSql()}) m JOIN "counterparty" c ON c."id" = m."counterpartyId"
             WHERE m."territoryId" = $1 AND m."validFrom" <= $2 AND (m."validTo" IS NULL OR m."validTo" > $3)
             ORDER BY c."erpId"`,
            [territoryId, day, since],
            MAX_COMPOSITION_MEMBERS,
        );
        return {
            territoryId: territory.id,
            name: territory.name,
            channelName: territory.channelName,
            departmentErpId: territory.departmentErpId,
            headAdministratorId: territory.headAdministratorId,
            assigneeAdministratorId: assignees[0]?.administratorId ?? null,
            memberErpIds: members.map(row => row.erpId),
        };
    }
}
