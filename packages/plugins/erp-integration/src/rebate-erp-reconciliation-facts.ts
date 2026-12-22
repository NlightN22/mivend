import type { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    SETTLEMENT_SOURCE_JOIN,
    SOURCE_CURRENCY,
    SOURCE_PARTNER_UUID,
    reachSql,
    recipientLeftSql,
    type PartnerReach,
} from '@mivend/plugin-rebate';
import { ctxQueryBounded } from 'shared';

import { ANSWERED_VERSION_JOIN } from './rebate-erp-answered-version';
import type { SettlementFacts } from './rebate-erp-reconciliation';

export const FACTS_CEILING = 20_000;

export interface FactsScope {
    ownerIds: string[] | null;
    linked?: PartnerReach['linked'];
    periodFrom?: string | null;
    periodTo?: string | null;
}

interface Row extends Omit<
    SettlementFacts,
    'amount' | 'sentAt' | 'sentAmount' | 'answeredVersion'
> {
    amount: string;
    sentAt: Date | null;
    sentAmount: string | null;
    answeredVersion: string | null;
}

const HEADER = `"payload" ->> 'type' IN ('ready', 'recovery') AND "status" IN ('pending', 'published', 'failed')`;
const OF_SETTLEMENT = `"event_type" = 'rebate-settlement.ready' AND "payload" ->> 'settlementUuid' = "o"."uuid"::text`;

// One row per confirmed settlement the ERP is meant to get (the amount sign is the one the sender requires).
export async function loadFacts(
    connection: TransactionalConnection,
    ctx: RequestContext,
    scope: FactsScope,
): Promise<SettlementFacts[]> {
    if (scope.ownerIds !== null && scope.ownerIds.length === 0) return [];
    const params: unknown[] = [];
    const clause = (sql: string, value: unknown): string => {
        params.push(value);
        return sql.replace('?', `$${params.length}`);
    };
    const where = [
        `"st"."status" = 'confirmed'`,
        `(CASE WHEN "st"."kind" = 'recovery' THEN "st"."amount" + "st"."adjustmentAmount" < 0
               ELSE "st"."amount" + "st"."adjustmentAmount" > 0 END)`,
        `${SOURCE_PARTNER_UUID} IS NOT NULL`,
    ];
    const reached = reachSql({ owners: scope.ownerIds, linked: scope.linked }, '"p"."id"', params);
    if (reached) where.push(reached);
    if (scope.periodFrom) where.push(clause(`"st"."periodTo" >= ?::date`, scope.periodFrom));
    if (scope.periodTo) where.push(clause(`"st"."periodTo" <= ?::date`, scope.periodTo));
    const rows = await ctxQueryBounded<Row>(
        connection,
        ctx,
        `SELECT "o"."uuid", "o"."number", "o"."kind", "o"."transferStatus", "o"."note", "o"."currency", "o"."amount"::text AS "amount",
                "o"."periodTo"::text AS "periodTo", "o"."partnerId", "o"."partnerName",
                ${recipientLeftSql('o')} AS "recipientLeft",
                "h"."status" AS "outboxStatus", "h"."published_at" AS "sentAt", "h"."version" AS "sentVersion",
                "h"."amount"::text AS "sentAmount", COALESCE("d"."variants", 0)::int AS "sentAmountVariants",
                "ack"."version" AS "answeredVersion"
           FROM (SELECT "st"."uuid", "st"."number", "st"."kind", "st"."erpTransferStatus" AS "transferStatus", "st"."erpTransferNote" AS "note",
                        "st"."amount" + "st"."adjustmentAmount" AS "amount", "st"."periodTo", "st"."id",
                        ${SOURCE_CURRENCY} AS "currency", ${SOURCE_PARTNER_UUID} AS "partnerUuid", "p"."id"::text AS "partnerId", "p"."name" AS "partnerName",
                        COALESCE("a"."recipientCounterpartyId", "x"."recipientCounterpartyId") AS "recipientCounterpartyId"
                   FROM rebate_settlement "st" ${SETTLEMENT_SOURCE_JOIN}
                   LEFT JOIN partner "p" ON "p"."uuid" = ${SOURCE_PARTNER_UUID}
                  WHERE ${where.join(' AND ')}) "o"
           LEFT JOIN LATERAL (SELECT "status", "published_at", ("payload" ->> 'version')::int AS "version", ("payload" ->> 'amount')::bigint AS "amount"
                                FROM integration_outbox WHERE ${OF_SETTLEMENT} AND ${HEADER} ORDER BY "id" DESC LIMIT 1) "h" ON true
           LEFT JOIN LATERAL (SELECT count(DISTINCT "payload" ->> 'amount') AS "variants" FROM integration_outbox
                               WHERE ${OF_SETTLEMENT} AND ${HEADER} AND "payload" ->> 'version' = "h"."version"::text) "d" ON true
           ${ANSWERED_VERSION_JOIN}
          ORDER BY "o"."periodTo" DESC, "o"."id" DESC`,
        params,
        FACTS_CEILING,
    );
    return rows.map(r => ({
        ...r,
        amount: Number(r.amount),
        sentAmount: r.sentAmount === null ? null : Number(r.sentAmount),
        answeredVersion: r.answeredVersion === null ? null : Number(r.answeredVersion),
        sentVersion: r.sentVersion === null ? null : Number(r.sentVersion),
    }));
}
