import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { clampTake, ctxQuery, ctxQueryBounded } from 'shared';

import type { RebateTemplateRules } from './rebate-agreement-validate';
import { type RebateProgress, type RebateScaleStep } from './rebate-scale';
import type { AssortmentProgress, AssortmentTerms } from './rebate-assortment';
import { agreementGoalSql } from './rebate-goal';
import type { CommitmentTerms, FulfilmentProgress } from './rebate-fulfilment';
import { RebateFactPort } from './rebate-fact-source';
import { currentWindow, measureRebate } from './rebate-measure';
import { measuredProgress } from './rebate-volume';
import { RebateGrowthBaseService } from './rebate-growth-base.service';
import type { GrowthProgress, GrowthTerms } from './rebate-growth';
import type { FieldRule } from './templates/mechanism-template.types';
import { callerRoleCodes, rolesAllow } from './templates/template-roles';

const AGREEMENT = `"a".uuid, "a".number, "a".version, "a"."partnerUuid", "a".status, "a"."templateUuid", "a"."templateVersion", "a".currency,
    "a"."periodFrom"::text, "a"."periodTo"::text, "a"."settlementInterval", "a".metric, "a".assortment, "a".growth, "a".scale, "a"."scaleMethod", "a"."limitAmount"::float8 AS "limitAmount",
    "a"."goalPartnerCommitmentUuid", "a"."commitmentTerms", "a"."goalAmount"::float8 AS "goalAmount", "a"."goalSnapshotAmount"::float8 AS "goalSnapshotAmount",
    (SELECT "c".number FROM partner_commitment "c" WHERE "c".uuid = "a"."goalPartnerCommitmentUuid") AS "goalPartnerCommitmentNumber",
    "a"."belowFloorAllowed", "a"."fundingOwnPercent"::float8 AS "fundingOwnPercent", "a"."fundingSupplierPercent"::float8 AS "fundingSupplierPercent", "a"."publishedToClient", "a"."supersedesUuid",
    EXISTS (SELECT 1 FROM rebate_recipient_change "rc" WHERE "rc"."agreementUuid" = "a".uuid AND "rc".status = 'approval') AS "recipientChangePending",
    "p".id::text AS "partnerId", "p".name AS "partnerName"`;
const AGREEMENT_FROM = `FROM rebate_agreement "a" LEFT JOIN partner "p" ON "p".uuid = "a"."partnerUuid"`;

type AgreementProgress = RebateProgress & {
    factBase: number;
    dataDate: Date;
    assortment: AssortmentProgress | null;
    growth: GrowthProgress | null;
    commitment?: FulfilmentProgress | null;
};

interface ProgressRow {
    metric: string;
    version: number;
    scale: RebateScaleStep[];
    goalAmount: string | null;
    assortment: AssortmentTerms | null;
    growth: GrowthTerms | null;
    commitmentTerms: CommitmentTerms | null;
    partnerUuid: string;
    currency: string;
    periodFrom: string;
    periodTo: string;
    settlementInterval: string;
}

@Injectable()
export class RebateReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: RebateFactPort,
        private readonly bases?: RebateGrowthBaseService,
    ) {}

    async agreement(ctx: RequestContext, uuid: string): Promise<Record<string, unknown> | null> {
        const [row] = await ctxQuery<Array<Record<string, unknown>>>(
            this.connection,
            ctx,
            `SELECT ${AGREEMENT} ${AGREEMENT_FROM} WHERE "a".uuid = $1 LIMIT 1`,
            [uuid],
        );
        return row ?? null;
    }

    // Every once-offered version, so a document keeps its template's name; a new document takes a `current` one.
    async templates(ctx: RequestContext): Promise<Array<Record<string, unknown>>> {
        const rows = await ctxQueryBounded<{
            uuid: string;
            key: string;
            version: number;
            nameKey: string | null;
            name: string | null;
            status: string;
            definition: RebateTemplateRules;
            allowedRoles: string[];
            fieldRules: FieldRule[];
        }>(
            this.connection,
            ctx,
            `SELECT uuid, key, version, "nameKey", name, status, definition,
                    "allowedRoles", "fieldRules" FROM rebate_template
              WHERE status <> 'draft' AND coalesce(definition->>'kind', 'agreement') IN ('agreement', 'program')
              ORDER BY key, version DESC`,
            [],
            500,
        );
        const restricted = rows.some(r => r.allowedRoles.length > 0);
        const held = restricted ? await callerRoleCodes(this.connection, ctx) : new Set<string>();
        return rows.map(r => ({
            usable: rolesAllow(r.allowedRoles, held),
            fieldRules: r.fieldRules,
            uuid: r.uuid,
            key: r.key,
            version: r.version,
            nameKey: r.nameKey,
            name: r.name,
            current: r.status === 'published',
            metrics: r.definition.metrics,
            scaleMethod: r.definition.scaleMethod ?? 'whole-turnover',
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
                    "ratePercent"::float8 AS "ratePercent", "settledBefore"::float8 AS "settledBefore", (amount + "adjustmentAmount")::float8 AS amount,
                    status, "erpTransferStatus", "baseFigure", "volumeKg"::float8 AS "volumeKg", "unweighedAmount"::float8 AS "unweighedAmount"
               FROM rebate_settlement WHERE "agreementUuid" = $1 ORDER BY "periodTo" DESC LIMIT $2`,
            [agreementUuid, clampTake(take)],
        );
    }

    // The fact is the base of the latest slice (a reversal too) of the current version; no slice yet means unknown, not zero progress.
    // An unmet assortment or commitment books no slice, so those are read live.
    async progress(ctx: RequestContext, agreementUuid: string): Promise<AgreementProgress | null> {
        const [agreement] = await ctxQuery<ProgressRow[]>(
            this.connection,
            ctx,
            `SELECT version, metric, scale, ${agreementGoalSql('rebate_agreement')}::text AS "goalAmount", assortment, growth, "commitmentTerms", "partnerUuid", currency,
                    "periodFrom"::text AS "periodFrom", "periodTo"::text AS "periodTo", "settlementInterval"
               FROM rebate_agreement WHERE uuid = $1 LIMIT 1`,
            [agreementUuid],
        );
        if (!agreement) return null;
        // Nothing is booked below the condition, so these are read live.
        if (agreement.assortment || agreement.growth || agreement.commitmentTerms)
            return this.liveProgress(ctx, agreementUuid, agreement);
        const [slice] = await ctxQuery<
            Array<{
                factBase: string;
                volumeKg: number | null;
                unweighedAmount: number | null;
                factDataDate: Date;
            }>
        >(
            this.connection,
            ctx,
            `SELECT "factBase"::text AS "factBase", "volumeKg"::float8 AS "volumeKg", "unweighedAmount"::float8 AS "unweighedAmount", "factDataDate" FROM rebate_accrual_slice
              WHERE "agreementUuid" = $1 AND "agreementVersion" = $2 ORDER BY "sliceTo" DESC, id DESC LIMIT 1`,
            [agreementUuid, agreement.version],
        );
        if (!slice) return null;
        const factBase = Number(slice.factBase);
        const goal = agreement.goalAmount === null ? null : Number(agreement.goalAmount);
        return {
            ...measuredProgress(
                { ...slice, amount: factBase, scale: agreement.scale },
                agreement.scale,
                goal,
            ),
            factBase,
            dataDate: slice.factDataDate,
            assortment: null,
            growth: null,
        };
    }

    private async liveProgress(
        ctx: RequestContext,
        uuid: string,
        agreement: ProgressRow,
    ): Promise<AgreementProgress | null> {
        const window = currentWindow(agreement, agreement.periodTo);
        if (new Date().toISOString().slice(0, 10) < agreement.periodFrom) return null;
        const owner = { kind: 'agreement', uuid } as const;
        const { from, to } = window;
        const growthBase = agreement.growth
            ? ((await this.bases?.stored(ctx, uuid, from, to)) ?? null)
            : undefined;
        const fact = await measureRebate(
            this.facts,
            ctx,
            { ...agreement, growthBase },
            from,
            to,
            owner,
        );
        if (!fact) return null;
        return {
            ...measuredProgress(fact, agreement.scale, null),
            factBase: fact.amount,
            dataDate: fact.dataDate,
            assortment: fact.assortment,
            growth: fact.growth,
        };
    }
}
