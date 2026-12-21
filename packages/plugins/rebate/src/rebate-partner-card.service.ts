import { Injectable } from '@nestjs/common';
import { RebateGrowthBaseService } from './rebate-growth-base.service';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { AssortmentProgress, AssortmentTerms } from './rebate-assortment';
import { amountToDate } from './rebate-forecast';
import type { GrowthProgress, GrowthTerms } from './rebate-growth';
import { RebateFactPort } from './rebate-fact-source';
import { currentWindow, measureRebate } from './rebate-measure';
import { partnerTakenSql } from './rebate-participant-limit';
import { measuredProgress, VOLUME_METRIC } from './rebate-volume';
import { programScope } from './rebate-program-scope';
import { type RebateProgress, type RebateScaleStep, type ScaleMethod } from './rebate-scale';
import { RebateReadService } from './rebate-read.service';
import { RebateScopePort } from './rebate-scope-port';
import { AVAILABLE_PROGRAMS_SQL, OPEN_PROGRAM } from './rebate-partner-card-available';
import {
    SETTLEMENT_SOURCE_JOIN,
    SOURCE_CURRENCY,
    SOURCE_KIND,
    SOURCE_NUMBER,
    SOURCE_UUID,
} from './rebate-settlement-source';

const TAKE = 20;

type CardProgress =
    | (RebateProgress & {
          factBase: number;
          dataDate: Date;
          assortment: AssortmentProgress | null;
          growth: GrowthProgress | null;
      })
    | null;

export type ProgramCheck =
    | 'matched'
    | 'not_matched'
    | 'unknown'
    | 'scope_missing'
    | 'mode_not_allowed'
    | 'not_open';

interface ParticipationRow {
    metric: string;
    participationUuid: string;
    programUuid: string;
    number: string;
    status: string;
    currency: string;
    periodFrom: string;
    periodTo: string;
    factTo: string;
    scale: RebateScaleStep[];
    assortment: AssortmentTerms | null;
    growth: GrowthTerms | null;
    settlementInterval: string;
    limitPerParticipant: number | null;
    goalAmount: number | null;
    joinedAt: Date;
    participationStatus: string;
    exitedOn: string | null;
    countedFrom: string | null;
}

// Everything the partner card shows about rebates, in a fixed number of queries whatever the partner holds.
@Injectable()
export class RebatePartnerCardService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly reads: RebateReadService,
        private readonly facts: RebateFactPort,
        private readonly scopes: RebateScopePort,
        private readonly bases?: RebateGrowthBaseService,
    ) {}

    async card(ctx: RequestContext, partnerUuid: string): Promise<Record<string, unknown>> {
        const [counts] = await this.query<{
            activeAgreementCount: number;
            programCount: number;
            availableProgramCount: number;
        }>(
            ctx,
            `SELECT (SELECT count(*) FROM rebate_agreement WHERE "partnerUuid" = $1 AND status = 'active')::int AS "activeAgreementCount",
                    (SELECT count(*) FROM rebate_program_participation WHERE "partnerUuid" = $1 AND status = 'joined')::int AS "programCount",
                    (SELECT count(*) FROM rebate_program p WHERE ${OPEN_PROGRAM})::int AS "availableProgramCount"`,
            [partnerUuid],
        );
        const [agreements, programs, availablePrograms, settlements] = await Promise.all([
            this.agreements(ctx, partnerUuid),
            this.programs(ctx, partnerUuid),
            this.query(ctx, AVAILABLE_PROGRAMS_SQL, [partnerUuid, TAKE]),
            this.settlements(ctx, partnerUuid),
        ]);
        return { ...counts, agreements, programs, availablePrograms, settlements };
    }

    async check(
        ctx: RequestContext,
        programUuid: string,
        partnerUuid: string,
    ): Promise<ProgramCheck> {
        const [row] = await this.query<{
            partnerId: number;
            open: boolean;
            joiningModes: string[] | null;
        }>(
            ctx,
            `SELECT pt.id AS "partnerId", (p.status = 'active' AND p."periodTo" >= current_date) AS open,
                    t.definition -> 'joiningModes' AS "joiningModes"
               FROM rebate_program p JOIN partner pt ON pt.uuid = $2 LEFT JOIN rebate_template t ON t.uuid = p."templateUuid"
              WHERE p.uuid = $1 LIMIT 1`,
            [programUuid, partnerUuid],
        );
        if (!row) return 'unknown';
        if (!row.open) return 'not_open';
        const scopeUuid = (await programScope(this.connection, ctx, programUuid))?.uuid;
        if (!scopeUuid) return 'scope_missing';
        const verdict = await this.scopes.evaluatePartner(ctx, scopeUuid, row.partnerId);
        if (verdict !== 'matched') return verdict;
        return (row.joiningModes ?? []).includes('manager') ? 'matched' : 'mode_not_allowed';
    }

    private query<T>(ctx: RequestContext, sql: string, params: unknown[]): Promise<T[]> {
        return ctxQuery<T[]>(this.connection, ctx, sql, params);
    }

    private async agreements(ctx: RequestContext, partnerUuid: string): Promise<unknown[]> {
        const rows = await this.reads.agreementsOfPartner(ctx, partnerUuid, TAKE);
        if (rows.length === 0) return [];
        const uuids = rows.map(r => r.uuid);
        const slices = await this.query<{
            agreementUuid: string;
            factBase: number;
            volumeKg: number | null;
            unweighedAmount: number | null;
            factDataDate: Date;
        }>(
            ctx,
            `SELECT DISTINCT ON (s."agreementUuid") s."agreementUuid", s."factBase"::float8 AS "factBase", s."volumeKg"::float8 AS "volumeKg", s."unweighedAmount"::float8 AS "unweighedAmount", s."factDataDate"
               FROM rebate_accrual_slice s JOIN rebate_agreement a
                 ON a.uuid = s."agreementUuid" AND a.version = s."agreementVersion"
              WHERE s."agreementUuid" = ANY($1::uuid[])
              ORDER BY s."agreementUuid", s."sliceTo" DESC, s.id DESC`,
            [uuids],
        );
        const sums = await this.query<{ agreementUuid: string; amount: number }>(
            ctx,
            `SELECT "agreementUuid", SUM(amount + "adjustmentAmount")::float8 AS amount FROM rebate_settlement
              WHERE "agreementUuid" = ANY($1::uuid[]) AND "erpTransferStatus" <> 'rejected' GROUP BY "agreementUuid"`,
            [uuids],
        );
        const slice = new Map(slices.map(s => [s.agreementUuid, s]));
        const confirmed = new Map(sums.map(s => [s.agreementUuid, s.amount]));
        const live = new Map<string, CardProgress>(
            await Promise.all(
                rows
                    .filter(r => r.assortment || r.growth || r.commitmentTerms)
                    .map(async r => {
                        const uuid = String(r.uuid);
                        return [uuid, await this.reads.progress(ctx, uuid)] as const;
                    }),
            ),
        );
        return rows.map(agreement => {
            const fact = slice.get(String(agreement.uuid));
            const goal = Number(agreement.goalAmount ?? agreement.goalSnapshotAmount ?? 0) || null;
            const booked: CardProgress = fact
                ? {
                      ...measuredProgress(
                          {
                              amount: fact.factBase,
                              volumeKg: fact.volumeKg,
                              unweighedAmount: fact.unweighedAmount,
                              scale: agreement.scale as RebateScaleStep[],
                          },
                          agreement.scale as RebateScaleStep[],
                          goal,
                      ),
                      factBase: fact.factBase,
                      dataDate: fact.factDataDate,
                      assortment: null,
                      growth: null,
                  }
                : null;
            const progress =
                agreement.assortment || agreement.growth || agreement.commitmentTerms
                    ? (live.get(String(agreement.uuid)) ?? null)
                    : booked;
            return {
                agreement,
                progress,
                // A commitment pays only once fulfilled, so there is no amount to date before that.
                forecastAmount:
                    progress && !agreement.commitmentTerms
                        ? amountToDate(
                              agreement.scale as RebateScaleStep[],
                              progress,
                              (agreement.limitAmount as number | null) ?? null,
                              // A volume scale is in kilograms: its single reached rate is what pays.
                              agreement.metric === VOLUME_METRIC
                                  ? 'whole-turnover'
                                  : (agreement.scaleMethod as ScaleMethod),
                          )
                        : null,
                confirmedAmount: confirmed.get(String(agreement.uuid)) ?? 0,
            };
        });
    }

    // The fact is one port call per distinct program period and currency, never one per row.
    private async programs(ctx: RequestContext, partnerUuid: string): Promise<unknown[]> {
        const rows = await this.query<ParticipationRow>(
            ctx,
            `SELECT p.uuid AS "programUuid", p.number, p.status, p.currency, p."periodFrom"::text AS "periodFrom",
                    p."periodTo"::text AS "periodTo", LEAST(p."periodTo", COALESCE(x."exitedOn", p."periodTo"))::text AS "factTo",
                    p.metric, p.scale, p.assortment, p.growth, x.uuid AS "participationUuid", p."settlementInterval", CASE WHEN p."limitPerParticipant" IS NOT NULL THEN GREATEST(p."limitPerParticipant" - ${partnerTakenSql('p.uuid', 'x."partnerUuid"', 'x.uuid')}, 0) END::float8 AS "limitPerParticipant", x."goalAmount"::float8 AS "goalAmount",
                    x."joinedAt", x.status AS "participationStatus", x."exitedOn"::text AS "exitedOn", x."countedFrom"::text AS "countedFrom"
               FROM rebate_program_participation x JOIN rebate_program p ON p.uuid = x."programUuid"
              WHERE x."partnerUuid" = $1 ORDER BY (x.status = 'joined') DESC, x.id DESC LIMIT $2`,
            [partnerUuid, TAKE],
        );
        const facts = new Map<string, ReturnType<typeof measureRebate>>();
        return Promise.all(
            rows.map(async row => {
                const live = row.participationStatus === 'joined' && row.status !== 'ended';
                if (!live)
                    return { ...row, progress: null, forecastAmount: null, outsideScope: false };
                const window = currentWindow(row, row.factTo);
                // A growth participant has a base of its own, so its fact is read per participation.
                const owned = row.growth ? row.participationUuid : row.programUuid;
                const key = `${owned}|${row.currency}|${window.from}|${window.to}`;
                const growthBase = row.growth
                    ? ((await this.bases?.stored(
                          ctx,
                          row.participationUuid,
                          window.from,
                          window.to,
                      )) ?? null)
                    : undefined;
                const read =
                    facts.get(key) ??
                    measureRebate(
                        this.facts,
                        ctx,
                        { ...row, partnerUuid, growthBase },
                        window.from,
                        window.to,
                        { kind: 'program', uuid: String(row.programUuid) },
                    );
                facts.set(key, read);
                const fact = await read;
                const progress: CardProgress = fact
                    ? {
                          ...measuredProgress(fact, row.scale, row.goalAmount),
                          factBase: fact.amount,
                          dataDate: fact.dataDate,
                          assortment: fact.assortment,
                          growth: fact.growth,
                      }
                    : null;
                const owner = { kind: 'program', uuid: String(row.programUuid) } as const;
                const outsideScope =
                    !fact && (await this.facts.isOutsideScope(ctx, owner, partnerUuid));
                const forecastAmount = progress
                    ? amountToDate(
                          row.scale,
                          progress,
                          row.limitPerParticipant ?? null,
                          'whole-turnover',
                      )
                    : null;
                return { ...row, progress, forecastAmount, outsideScope };
            }),
        );
    }

    private async settlements(ctx: RequestContext, partnerUuid: string): Promise<unknown[]> {
        const rows = await this.query<
            Record<string, unknown> & {
                sourceKind: string;
                sourceUuid: string;
                sourceNumber: string;
                currency: string;
            }
        >(
            ctx,
            `SELECT "st".uuid, "st".number, "st"."agreementUuid", "st"."periodFrom"::text AS "periodFrom", "st"."periodTo"::text AS "periodTo",
                    "st"."factBase"::float8 AS "factBase", "st"."ratePercent"::float8 AS "ratePercent",
                    "st"."settledBefore"::float8 AS "settledBefore", ("st".amount + "st"."adjustmentAmount")::float8 AS amount, "st".status, "st"."erpTransferStatus",
                    ${SOURCE_KIND} AS "sourceKind", ${SOURCE_UUID} AS "sourceUuid", ${SOURCE_NUMBER} AS "sourceNumber",
                    ${SOURCE_CURRENCY} AS currency
               FROM rebate_settlement "st" ${SETTLEMENT_SOURCE_JOIN}
              WHERE "st"."agreementUuid" IN (SELECT uuid FROM rebate_agreement WHERE "partnerUuid" = $1
                    UNION ALL SELECT uuid FROM rebate_program_participation WHERE "partnerUuid" = $1)
              ORDER BY "st"."periodTo" DESC, "st".id DESC LIMIT $2`,
            [partnerUuid, TAKE],
        );
        return rows.map(({ sourceKind, sourceUuid, sourceNumber, currency, ...settlement }) => ({
            settlement,
            sourceKind,
            sourceUuid,
            sourceNumber,
            currency,
        }));
    }
}
