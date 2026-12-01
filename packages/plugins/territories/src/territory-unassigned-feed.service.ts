import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import { CONTROLLED_GROUPS_SQL } from './control-closure';
import { todayIso } from './date-rules';
import { SINCE_SQL } from './unassigned-query';

export interface UnassignedFeedItem {
    counterpartyErpId: string;
    counterpartyName: string;
    channelUuid: string;
    channelName: string;
    daysWithout: number;
}

const FEED_CEILING = 50_000;

// Same rows as the coverage "Without territory" list, but for one department across all its channels and without a caller scope.
const BASE = `FROM ${CONTROLLED_GROUPS_SQL} cg
    JOIN "sales_channel" ch ON ch."id" = cg."channelId"
    JOIN "counterparty" c ON c."erpGroupLabel" = cg."groupErpId"
    LEFT JOIN (SELECT "counterpartyId", "channelId", MAX("validTo") AS "lastTo" FROM "territory_member"
               GROUP BY "counterpartyId", "channelId") lm
      ON lm."counterpartyId" = c.id AND lm."channelId" = ch.id
    WHERE c."isActive" = true
      AND NOT EXISTS (SELECT 1 FROM "territory_member" om WHERE om."counterpartyId" = c.id
            AND om."channelId" = ch.id AND (om."validTo" IS NULL OR om."validTo" > $1::date))`;

@Injectable()
export class TerritoryUnassignedFeedService {
    constructor(private readonly connection: TransactionalConnection) {}

    async departmentsWithUnassigned(ctx: RequestContext): Promise<string[]> {
        const rows = await ctxQueryBounded<{ departmentErpId: string }>(
            this.connection,
            ctx,
            `SELECT DISTINCT c."departmentId" AS "departmentErpId" ${BASE} AND c."departmentId" IS NOT NULL`,
            [todayIso()],
            FEED_CEILING,
        );
        return rows.map(row => row.departmentErpId);
    }

    async departmentName(ctx: RequestContext, departmentErpId: string): Promise<string | null> {
        const rows = await ctxQueryBounded<{ name: string }>(
            this.connection,
            ctx,
            `SELECT "name" FROM "department" WHERE "erpId" = $1`,
            [departmentErpId],
            1,
        );
        return rows[0]?.name ?? null;
    }

    async listForDepartment(
        ctx: RequestContext,
        departmentErpId: string,
    ): Promise<UnassignedFeedItem[]> {
        const rows = await ctxQueryBounded<{
            counterpartyErpId: string;
            counterpartyName: string;
            channelUuid: string;
            channelName: string;
            daysWithout: number;
        }>(
            this.connection,
            ctx,
            `SELECT c."erpId" AS "counterpartyErpId", c."shortName" AS "counterpartyName",
                    ch."uuid"::text AS "channelUuid", ch."name" AS "channelName",
                    ($1::date - ${SINCE_SQL})::int AS "daysWithout"
             ${BASE} AND c."departmentId" = $2
             ORDER BY "daysWithout" DESC, c."erpId", ch."uuid"`,
            [todayIso(), departmentErpId],
            FEED_CEILING,
        );
        return rows.map(row => ({ ...row, daysWithout: Number(row.daysWithout) }));
    }
}
