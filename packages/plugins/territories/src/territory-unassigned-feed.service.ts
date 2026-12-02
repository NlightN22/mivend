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

// Same rows as the coverage "Without territory" list, across all channels and without a caller scope.
const BASE = `FROM ${CONTROLLED_GROUPS_SQL} cg
    JOIN "sales_channel" ch ON ch."id" = cg."channelId"
    JOIN "counterparty" c ON c."erpGroupLabel" = cg."groupErpId"
    LEFT JOIN (SELECT "counterpartyId", "channelId", MAX("validTo") AS "lastTo" FROM "territory_member"
               WHERE "kind" = 'primary' GROUP BY "counterpartyId", "channelId") lm
      ON lm."counterpartyId" = c.id AND lm."channelId" = ch.id
    WHERE c."isActive" = true
      AND NOT EXISTS (SELECT 1 FROM "territory_member" om WHERE om."counterpartyId" = c.id
            AND om."channelId" = ch.id AND om."kind" = 'primary' AND (om."validTo" IS NULL OR om."validTo" > $1::date))`;

export interface UnassignedRecipient {
    kind: 'assignee' | 'department';
    id: string;
}

// The head one step above the counterparty's ERP manager; with no head the manager's own id (Work then walks up the chain);
// with no manager the top of the hierarchy (a data error, the owner's rule); with no single top, the department.
const HEAD_SQL = `(SELECT em."managerErpIds"[1] FROM "employee_manager" em WHERE em."erpId" = c."managerErpId"
    AND em."isActive" = true AND em."isDeleted" = false AND cardinality(em."managerErpIds") > 0)`;
const TOP_SQL = `(SELECT MIN(em."erpId") FROM "employee_manager" em
    WHERE em."absenceReason" = 'EMPLOYEE_MANAGER_ABSENCE_REASON_ROOT_ROW' AND em."isActive" = true AND em."isDeleted" = false
    HAVING COUNT(*) = 1)`;
const ASSIGNEE_SQL = `COALESCE(${HEAD_SQL}, c."managerErpId", ${TOP_SQL})`;
const RECIPIENT_FILTER = (kindParam: string, idParam: string): string =>
    `AND (CASE WHEN ${ASSIGNEE_SQL} IS NOT NULL THEN 'assignee' ELSE 'department' END) = ${kindParam}
     AND COALESCE(${ASSIGNEE_SQL}, c."departmentId") = ${idParam}`;

@Injectable()
export class TerritoryUnassignedFeedService {
    constructor(private readonly connection: TransactionalConnection) {}

    async recipientsWithUnassigned(ctx: RequestContext): Promise<UnassignedRecipient[]> {
        return ctxQueryBounded<UnassignedRecipient>(
            this.connection,
            ctx,
            `SELECT DISTINCT CASE WHEN ${ASSIGNEE_SQL} IS NOT NULL THEN 'assignee' ELSE 'department' END AS "kind",
                    COALESCE(${ASSIGNEE_SQL}, c."departmentId") AS "id"
             ${BASE} AND COALESCE(${ASSIGNEE_SQL}, c."departmentId") IS NOT NULL`,
            [todayIso()],
            FEED_CEILING,
        );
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

    async listForRecipient(
        ctx: RequestContext,
        recipient: UnassignedRecipient,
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
             ${BASE} ${RECIPIENT_FILTER('$2', '$3')}
             ORDER BY "daysWithout" DESC, c."erpId", ch."uuid"`,
            [todayIso(), recipient.kind, recipient.id],
            FEED_CEILING,
        );
        return rows.map(row => ({ ...row, daysWithout: Number(row.daysWithout) }));
    }
}
