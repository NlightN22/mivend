import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded, partnerOwnerSql } from 'shared';

import { CONTROLLED_GROUPS_SQL } from './control-closure';
import { todayIso } from './date-rules';
import { TOP_ERP_ID_SQL } from './hierarchy-top-sql';

export interface UnassignedFeedItem {
    partnerUuid: string;
    partnerNumber: string;
    partnerName: string;
    counterpartiesCount: number;
    channelUuid: string;
    channelName: string;
    daysWithout: number;
}

const FEED_CEILING = 50_000;

// One row per controlled partner and channel with no open primary member; the same partners as the coverage "Without territory" list, across all channels and without a caller scope.
const ROWS = `SELECT p.id AS "partnerId", p."uuid"::text AS "partnerUuid", p."number" AS "partnerNumber", p."name" AS "partnerName",
        ch."uuid"::text AS "channelUuid", ch."name" AS "channelName", COUNT(DISTINCT c.id)::int AS "counterpartiesCount",
        MIN(c."departmentId") AS "departmentId",
        ($1::date - GREATEST(p."createdAt"::date, COALESCE(MAX(lm."lastTo"), DATE '1970-01-01')))::int AS "daysWithout"
    FROM ${CONTROLLED_GROUPS_SQL} cg
    JOIN "sales_channel" ch ON ch."id" = cg."channelId"
    JOIN "counterparty" c ON c."erpGroupLabel" = cg."groupErpId" AND c."isActive" = true
    JOIN "partner_counterparty" pc ON pc."counterpartyId" = c.id AND pc."validFrom" <= $1::date
        AND (pc."validTo" IS NULL OR pc."validTo" > $1::date)
    JOIN "partner" p ON p.id = pc."partnerId" AND p."status" = 'active' AND p."retiredIntoPartnerId" IS NULL
    LEFT JOIN (SELECT "partnerId", "channelId", MAX("validTo") AS "lastTo" FROM "partner_territory_member"
               WHERE "kind" = 'primary' GROUP BY "partnerId", "channelId") lm
      ON lm."partnerId" = p.id AND lm."channelId" = ch.id
    WHERE NOT EXISTS (SELECT 1 FROM "partner_territory_member" om WHERE om."partnerId" = p.id
            AND om."channelId" = ch.id AND om."kind" = 'primary' AND (om."validTo" IS NULL OR om."validTo" > $1::date))
    GROUP BY p.id, ch.id`;

const OWNER_ERP_SQL = `(SELECT a."customFieldsErpid" FROM "administrator" a
    WHERE a."id"::text = ${partnerOwnerSql('r."partnerId"', '$1::date')})`;
const BASE = `FROM (SELECT r.*, ${OWNER_ERP_SQL} AS "ownerErp" FROM (${ROWS}) r) o`;

export interface UnassignedRecipient {
    kind: 'assignee' | 'department';
    id: string;
}

// The head one step above the partner owner; with no head the owner's own id (Work then walks up the chain);
// with no owner the top of the hierarchy (a data error, the owner's rule); with no single top, the department.
const HEAD_SQL = `(SELECT em."managerErpIds"[1] FROM "employee_manager" em WHERE em."erpId" = o."ownerErp"
    AND em."isActive" = true AND em."isDeleted" = false AND cardinality(em."managerErpIds") > 0)`;
const ASSIGNEE_SQL = `COALESCE(${HEAD_SQL}, o."ownerErp", ${TOP_ERP_ID_SQL})`;
const RECIPIENT_FILTER = (kindParam: string, idParam: string): string =>
    `WHERE (CASE WHEN ${ASSIGNEE_SQL} IS NOT NULL THEN 'assignee' ELSE 'department' END) = ${kindParam}
     AND COALESCE(${ASSIGNEE_SQL}, o."departmentId") = ${idParam}`;

@Injectable()
export class TerritoryUnassignedFeedService {
    constructor(private readonly connection: TransactionalConnection) {}

    async recipientsWithUnassigned(ctx: RequestContext): Promise<UnassignedRecipient[]> {
        return ctxQueryBounded<UnassignedRecipient>(
            this.connection,
            ctx,
            `SELECT DISTINCT CASE WHEN ${ASSIGNEE_SQL} IS NOT NULL THEN 'assignee' ELSE 'department' END AS "kind",
                    COALESCE(${ASSIGNEE_SQL}, o."departmentId") AS "id"
             ${BASE} WHERE COALESCE(${ASSIGNEE_SQL}, o."departmentId") IS NOT NULL`,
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
        const rows = await ctxQueryBounded<UnassignedFeedItem>(
            this.connection,
            ctx,
            `SELECT o."partnerUuid", o."partnerNumber", o."partnerName", o."counterpartiesCount",
                    o."channelUuid", o."channelName", o."daysWithout"
             ${BASE} ${RECIPIENT_FILTER('$2', '$3')}
             ORDER BY o."daysWithout" DESC, o."partnerNumber", o."channelUuid"`,
            [todayIso(), recipient.kind, recipient.id],
            FEED_CEILING,
        );
        return rows.map(row => ({
            ...row,
            counterpartiesCount: Number(row.counterpartiesCount),
            daysWithout: Number(row.daysWithout),
        }));
    }
}
