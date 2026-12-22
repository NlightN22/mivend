import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import {
    CAPPED_COUNT_CEILING,
    clampSkip,
    clampTake,
    ctxQuery,
    partnerPrimaryTerritoryNamesSql,
    QueryTooLargeError,
} from 'shared';

import { agreementBrandNamesSql, agreementWholeAssortmentSql } from './rebate-register-brand-sql';
import {
    AGREEMENT_CONFIG,
    SETTLEMENT_CONFIG,
    buildList,
    type BuiltList,
    type RegisterListInput,
} from './rebate-register-query';
import { agreementGoalSql } from './rebate-goal';
import { toAgreementItem, type AgreementRow } from './rebate-register-item';
import { REACH_ALL, type PartnerReach } from './rebate-partner-reach';
import { registerOwners } from './rebate-register-owners';
import {
    SETTLEMENT_SOURCE_JOIN,
    SOURCE_CURRENCY,
    SOURCE_KIND,
    SOURCE_NUMBER,
    SOURCE_PARTNER_UUID,
    SOURCE_UUID,
} from './rebate-settlement-source';

const AGREEMENT_FROM = `FROM rebate_agreement "a" LEFT JOIN partner "p" ON "p"."uuid" = "a"."partnerUuid"`;
const SETTLEMENT_FROM = `FROM rebate_settlement "st" ${SETTLEMENT_SOURCE_JOIN}
    LEFT JOIN partner "p" ON "p"."uuid" = ${SOURCE_PARTNER_UUID}`;
const SETTLEMENT_SOURCE = `${SOURCE_KIND} AS "sourceKind", ${SOURCE_UUID} AS "sourceUuid", ${SOURCE_NUMBER} AS "sourceNumber",
    ${SOURCE_PARTNER_UUID} AS "partnerUuid", ${SOURCE_CURRENCY} AS "currency"`;

const ADJUSTMENTS_SHOWN = 100;

export interface RegisterPage<T> {
    items: T[];
    totalItems: number;
    totalItemsCapped: boolean;
}

@Injectable()
export class RebateRegisterService {
    constructor(private readonly connection: TransactionalConnection) {}

    async agreements(
        ctx: RequestContext,
        input: RegisterListInput | null | undefined,
        reach: PartnerReach = REACH_ALL,
    ): Promise<RegisterPage<Record<string, unknown>>> {
        const list = buildList(AGREEMENT_CONFIG, input ?? {}, reach);
        const total = await this.count(ctx, AGREEMENT_FROM, list, input);
        const rows = await this.page<AgreementRow>(
            ctx,
            `SELECT "a"."uuid", "a"."number", "a"."partnerUuid", "p"."id"::text AS "partnerId", "p"."name" AS "partnerName",
                    ${partnerPrimaryTerritoryNamesSql('"p"."id"')} AS "territoryNames",
                    ${agreementBrandNamesSql('"a"')} AS "brandNames",
                    ${agreementWholeAssortmentSql('"a"')} AS "wholeAssortment",
                    "a"."status", "a"."currency", "a"."periodFrom"::text AS "periodFrom",
                    "a"."periodTo"::text AS "periodTo", "a"."settlementInterval", "a".metric, "a"."scale", ${agreementGoalSql('"a"')}::float8 AS "goalAmount",
                    "sl"."factBase"::float8 AS "factBase", "sl"."volumeKg"::float8 AS "volumeKg", "ac"."accrued"::float8 AS "expectedBonus",
                    "ls"."number" AS "lastSettlementNumber",
                    "ls"."periodFrom"::text AS "lastSettlementPeriodFrom", "ls"."periodTo"::text AS "lastSettlementPeriodTo",
                    "ls"."amount"::float8 AS "lastSettlementAmount"
               ${AGREEMENT_FROM}
               LEFT JOIN LATERAL (SELECT "factBase", "volumeKg" FROM rebate_accrual_slice "s"
                    WHERE "s"."agreementUuid" = "a"."uuid" AND "s"."agreementVersion" = "a"."version"
                    ORDER BY "s"."sliceTo" DESC, "s"."id" DESC LIMIT 1) "sl" ON true
               LEFT JOIN LATERAL (SELECT SUM("amountAccrued") AS "accrued" FROM rebate_accrual_slice "s"
                    WHERE "s"."agreementUuid" = "a"."uuid" AND "s"."agreementVersion" = "a"."version") "ac" ON true
               LEFT JOIN LATERAL (SELECT "number", "periodFrom", "periodTo", "amount" + "adjustmentAmount" AS "amount" FROM rebate_settlement "t"
                    WHERE "t"."agreementUuid" = "a"."uuid" ORDER BY "t"."periodTo" DESC, "t"."id" DESC LIMIT 1) "ls" ON true`,
            list,
            input,
        );
        const owners = await registerOwners(
            this.connection,
            ctx,
            rows.map(r => r.partnerUuid),
        );
        return { ...total, items: rows.map(r => toAgreementItem(r, owners.get(r.partnerUuid))) };
    }

    async settlements(
        ctx: RequestContext,
        input: RegisterListInput | null | undefined,
        reach: PartnerReach = REACH_ALL,
    ): Promise<RegisterPage<Record<string, unknown>>> {
        const list = buildList(SETTLEMENT_CONFIG, input ?? {}, reach);
        const total = await this.count(ctx, SETTLEMENT_FROM, list, input);
        const items = await this.page<Record<string, unknown>>(
            ctx,
            `SELECT "st"."uuid", "st"."number", ${SETTLEMENT_SOURCE}, "p"."id"::text AS "partnerId", "p"."name" AS "partnerName",
                    "st"."periodFrom"::text AS "periodFrom", "st"."periodTo"::text AS "periodTo",
                    "st"."factBase"::float8 AS "factBase", ("st"."amount" + "st"."adjustmentAmount")::float8 AS "amount",
                    "st"."kind", "st"."status", "st"."erpTransferStatus"
               ${SETTLEMENT_FROM}`,
            list,
            input,
        );
        return { ...total, items };
    }

    async settlement(ctx: RequestContext, uuid: string): Promise<Record<string, unknown> | null> {
        const [row] = await ctxQuery<Array<Record<string, unknown>>>(
            this.connection,
            ctx,
            `SELECT "st"."uuid", "st"."number", ${SETTLEMENT_SOURCE}, "st"."agreementVersion" AS "sourceVersion",
                    "p"."id"::text AS "partnerId", "p"."name" AS "partnerName",
                    "st"."periodFrom"::text AS "periodFrom", "st"."periodTo"::text AS "periodTo",
                    "st"."factBase"::float8 AS "factBase", "st"."ratePercent"::float8 AS "ratePercent",
                    "st"."settledBefore"::float8 AS "settledBefore", ("st"."amount" + "st"."adjustmentAmount")::float8 AS "amount",
                    "st"."amount"::float8 AS "calculatedAmount", "st"."adjustmentAmount"::float8 AS "adjustmentAmount",
                    "st"."revision", "st"."reviewNote", "st"."reviewedAt", "st"."status",
                    ("st"."kind" = 'regular' AND NOT EXISTS (SELECT 1 FROM rebate_settlement "l" WHERE "l"."agreementUuid" = "st"."agreementUuid"
                        AND "l"."periodTo" > "st"."periodTo")) AS "canRecalculate",
                    "st"."erpTransferStatus", "st"."erpId", "st"."erpTransferNote", "st"."correctsSettlementUuid",
                    "st"."kind", "st"."correctsSettlementUuid" AS "linkedSettlementUuid", "o"."number" AS "linkedSettlementNumber",
                    "st"."recalculationVersion", "st"."baseFigure", "st"."volumeKg"::float8 AS "volumeKg", "st"."unweighedAmount"::float8 AS "unweighedAmount",
                    (SELECT count(*) FROM rebate_settlement_line "ln" WHERE "ln"."settlementUuid" = "st"."uuid")::int AS "lineCount"
               ${SETTLEMENT_FROM} LEFT JOIN rebate_settlement "o" ON "o"."uuid" = "st"."correctsSettlementUuid" WHERE "st"."uuid" = $1 LIMIT 1`,
            [uuid],
        );
        if (!row) return null;
        const adjustments = await ctxQuery<Array<Record<string, unknown>>>(
            this.connection,
            ctx,
            `SELECT uuid, amount::float8 AS amount, reason, "createdAt" FROM rebate_settlement_adjustment
              WHERE "settlementUuid" = $1 ORDER BY id DESC LIMIT $2`,
            [uuid, ADJUSTMENTS_SHOWN],
        );
        return { ...row, adjustments };
    }

    private async count(
        ctx: RequestContext,
        from: string,
        list: BuiltList,
        input: RegisterListInput | null | undefined,
    ): Promise<{ totalItems: number; totalItemsCapped: boolean }> {
        if (clampSkip(input?.skip ?? undefined) > CAPPED_COUNT_CEILING)
            throw new QueryTooLargeError(CAPPED_COUNT_CEILING);
        const [row] = await ctxQuery<Array<{ total: string }>>(
            this.connection,
            ctx,
            `SELECT count(*) AS total FROM (SELECT 1 ${from} WHERE ${list.where} LIMIT ${CAPPED_COUNT_CEILING + 1}) "capped"`,
            list.values,
        );
        const counted = Number(row?.total ?? 0);
        return {
            totalItems: Math.min(counted, CAPPED_COUNT_CEILING),
            totalItemsCapped: counted > CAPPED_COUNT_CEILING,
        };
    }

    private async page<T>(
        ctx: RequestContext,
        select: string,
        list: BuiltList,
        input: RegisterListInput | null | undefined,
    ): Promise<T[]> {
        const take = clampTake(input?.take ?? undefined);
        if (take === 0) return [];
        const n = list.values.length;
        return ctxQuery<T[]>(
            this.connection,
            ctx,
            `${select} WHERE ${list.where} ORDER BY ${list.orderBy} LIMIT $${n + 1} OFFSET $${n + 2}`,
            [...list.values, take, clampSkip(input?.skip ?? undefined)],
        );
    }
}
