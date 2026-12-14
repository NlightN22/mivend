import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { clampTake, ctxQuery } from 'shared';

import type { RebateTemplateRules } from './rebate-agreement-validate';
import { progressOf, type RebateProgress, type RebateScaleStep } from './rebate-scale';

const AGREEMENT = `"a".uuid, "a".number, "a".version, "a"."partnerUuid", "a".status, "a"."templateUuid", "a"."templateVersion", "a".currency,
    "a"."periodFrom"::text, "a"."periodTo"::text, "a"."settlementInterval", "a".metric, "a".scale, "a"."limitAmount"::float8 AS "limitAmount",
    "a"."goalCommitmentUuid", "a"."goalAmount"::float8 AS "goalAmount", "a"."publishedToClient",
    "p".id::text AS "partnerId", "p".name AS "partnerName"`;
const AGREEMENT_FROM = `FROM rebate_agreement "a" LEFT JOIN partner "p" ON "p".uuid = "a"."partnerUuid"`;

@Injectable()
export class RebateReadService {
    constructor(private readonly connection: TransactionalConnection) {}

    async agreement(ctx: RequestContext, uuid: string): Promise<Record<string, unknown> | null> {
        const [row] = await ctxQuery<Array<Record<string, unknown>>>(
            this.connection,
            ctx,
            `SELECT ${AGREEMENT} ${AGREEMENT_FROM} WHERE "a".uuid = $1 LIMIT 1`,
            [uuid],
        );
        return row ?? null;
    }

    // What a new rebate document may choose from: the published version of each rebate template.
    async templates(ctx: RequestContext): Promise<Array<Record<string, unknown>>> {
        const rows = await ctxQuery<
            Array<{
                uuid: string;
                key: string;
                version: number;
                nameKey: string | null;
                name: string | null;
                definition: RebateTemplateRules;
            }>
        >(
            this.connection,
            ctx,
            `SELECT uuid, key, version, "nameKey", name, definition FROM rebate_template
              WHERE status = 'published' AND coalesce(definition->>'kind', 'agreement') IN ('agreement', 'program')
              ORDER BY key, version DESC LIMIT 100`,
        );
        return rows.map(r => ({
            uuid: r.uuid,
            key: r.key,
            version: r.version,
            nameKey: r.nameKey,
            name: r.name,
            metrics: r.definition.metrics,
            intervals: r.definition.intervals,
            kind: r.definition.kind ?? 'agreement',
            goalKinds: r.definition.goalKinds ?? [],
            budgetPolicies: r.definition.budgetPolicies ?? [],
            joiningModes: r.definition.joiningModes ?? [],
        }));
    }

    agreementsOfPartner(
        ctx: RequestContext,
        partnerUuid: string,
        take?: number,
    ): Promise<Array<Record<string, unknown>>> {
        return ctxQuery(
            this.connection,
            ctx,
            `SELECT ${AGREEMENT} ${AGREEMENT_FROM} WHERE "a"."partnerUuid" = $1 ORDER BY "a".id DESC LIMIT $2`,
            [partnerUuid, clampTake(take)],
        );
    }

    settlements(
        ctx: RequestContext,
        agreementUuid: string,
        take?: number,
    ): Promise<Array<Record<string, unknown>>> {
        return ctxQuery(
            this.connection,
            ctx,
            `SELECT uuid, number, "agreementUuid", "periodFrom"::text, "periodTo"::text, "factBase"::float8 AS "factBase",
                    "ratePercent"::float8 AS "ratePercent", "settledBefore"::float8 AS "settledBefore", amount::float8 AS amount,
                    status, "erpTransferStatus"
               FROM rebate_settlement WHERE "agreementUuid" = $1 ORDER BY "periodTo" DESC LIMIT $2`,
            [agreementUuid, clampTake(take)],
        );
    }

    // The fact is the base of the latest slice (a reversal too) of the current version; no slice yet means unknown, not zero progress.
    async progress(
        ctx: RequestContext,
        agreementUuid: string,
    ): Promise<(RebateProgress & { factBase: number; dataDate: Date }) | null> {
        const [agreement] = await ctxQuery<
            Array<{ version: number; scale: RebateScaleStep[]; goalAmount: string | null }>
        >(
            this.connection,
            ctx,
            `SELECT version, scale, "goalAmount"::text AS "goalAmount" FROM rebate_agreement WHERE uuid = $1 LIMIT 1`,
            [agreementUuid],
        );
        if (!agreement) return null;
        const [slice] = await ctxQuery<Array<{ factBase: string; factDataDate: Date }>>(
            this.connection,
            ctx,
            `SELECT "factBase"::text AS "factBase", "factDataDate" FROM rebate_accrual_slice
              WHERE "agreementUuid" = $1 AND "agreementVersion" = $2 ORDER BY "sliceTo" DESC, id DESC LIMIT 1`,
            [agreementUuid, agreement.version],
        );
        if (!slice) return null;
        const factBase = Number(slice.factBase);
        const goal = agreement.goalAmount === null ? null : Number(agreement.goalAmount);
        return {
            ...progressOf(agreement.scale, factBase, goal),
            factBase,
            dataDate: slice.factDataDate,
        };
    }
}
