import { Injectable } from '@nestjs/common';
import { RebateGrowthBaseService } from './rebate-growth-base.service';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { clampTake, ctxQuery, ownershipClause } from 'shared';

import { REACH_ALL, reachSql, type PartnerReach } from './rebate-partner-reach';

import { RebateFactPort } from './rebate-fact-source';
import { type RebateProgress, type RebateScaleStep } from './rebate-scale';
import type { AssortmentProgress, AssortmentTerms } from './rebate-assortment';
import type { GrowthProgress, GrowthTerms } from './rebate-growth';
import { currentWindow, measureRebate } from './rebate-measure';
import { measuredProgress } from './rebate-volume';

const PROGRAM = `uuid, number, version, status, "templateUuid", "templateVersion", currency, "periodFrom"::text,
    "periodTo"::text, "settlementInterval", metric, assortment, growth, scale, "limitPerParticipant"::float8 AS "limitPerParticipant",
    "limitProgram"::float8 AS "limitProgram", "goalKind", "goalAmount"::float8 AS "goalAmount",
    "basePeriodFrom"::text, "basePeriodTo"::text, "zeroBaseAllowed", "budgetPolicy", "publishedToClient", "requiresAcceptance", "belowFloorAllowed", "fundingOwnPercent"::float8 AS "fundingOwnPercent", "fundingSupplierPercent"::float8 AS "fundingSupplierPercent", version AS "termsVersion"`;

const CREATOR_SQL = `(SELECT "ad"."id"::text FROM "administrator" "ad"
    WHERE "ad"."userId" = rebate_program."createdByUserId" LIMIT 1)`;

const PARTICIPATION = `x.uuid, x."programUuid", x."programVersion", x."partnerUuid", x."baseAmount"::float8 AS "baseAmount",
    x."goalAmount"::float8 AS "goalAmount", x."goalPartnerCommitmentUuid",
    (SELECT c.number FROM partner_commitment c WHERE c.uuid = x."goalPartnerCommitmentUuid") AS "goalPartnerCommitmentNumber", x."joiningMode", x."joinedAt", x.status, x."publishedToClient", x."exitedOn"::text, x."countedFrom"::text AS "countedFrom",
    pt.id::text AS "partnerId", pt.name AS "partnerName",
    (SELECT max(a."termsVersion") FROM rebate_program_acceptance a
      WHERE a."programUuid" = x."programUuid" AND a."partnerUuid" = x."partnerUuid") AS "acceptedTermsVersion",
    (SELECT pr."requiresAcceptance" AND NOT EXISTS (SELECT 1 FROM rebate_program_acceptance a
      WHERE a."programUuid" = pr.uuid AND a."partnerUuid" = x."partnerUuid" AND a."termsVersion" = pr.version)
       FROM rebate_program pr WHERE pr.uuid = x."programUuid") AS "needsAcceptance"`;
const PARTICIPATION_FROM = `rebate_program_participation x LEFT JOIN partner pt ON pt.uuid = x."partnerUuid"`;

type ProgramProgress = RebateProgress & {
    volumeKg: number | null;
    unweighedAmount: number | null;
    factBase: number;
    dataDate: Date;
    assortment: AssortmentProgress | null;
    growth: GrowthProgress | null;
};

interface ProgressRow {
    metric: string;
    participationUuid: string;
    scale: RebateScaleStep[];
    assortment: AssortmentTerms | null;
    growth: GrowthTerms | null;
    currency: string;
    settlementInterval: string;
    periodFrom: string;
    countedFrom: string | null;
    periodTo: string;
    factTo: string;
    goalAmount: string | null;
}

@Injectable()
export class RebateProgramReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly facts: RebateFactPort,
        private readonly bases?: RebateGrowthBaseService,
    ) {}

    async program(ctx: RequestContext, uuid: string): Promise<Record<string, unknown> | null> {
        const [row] = await ctxQuery<Array<Record<string, unknown>>>(
            this.connection,
            ctx,
            `SELECT ${PROGRAM} FROM rebate_program WHERE uuid = $1 LIMIT 1`,
            [uuid],
        );
        return row ?? null;
    }

    // A program has no partner, so its responsible is whoever drafted it.
    programs(
        ctx: RequestContext,
        take?: number,
        ownerIds: string[] | null = null,
    ): Promise<Array<Record<string, unknown>>> {
        const owned = ownershipClause(CREATOR_SQL, ownerIds);
        const where = owned ? `WHERE ${owned.sql.replace(/(?<!:):[a-z]+\d+/, '$2')}` : '';
        return ctxQuery(
            this.connection,
            ctx,
            `SELECT ${PROGRAM} FROM rebate_program ${where} ORDER BY id DESC LIMIT $1`,
            [clampTake(take), ...Object.values(owned?.params ?? {})],
        );
    }

    async participantCount(ctx: RequestContext, programUuid: string): Promise<number> {
        const [{ n }] = await ctxQuery<Array<{ n: number }>>(
            this.connection,
            ctx,
            `SELECT count(*)::int AS n FROM rebate_program_participation
              WHERE "programUuid" = $1 AND status = 'joined'`,
            [programUuid],
        );
        return n;
    }

    participants(
        ctx: RequestContext,
        programUuid: string,
        take?: number,
        reach: PartnerReach = REACH_ALL,
    ): Promise<Array<Record<string, unknown>>> {
        const values: unknown[] = [programUuid, clampTake(take)];
        const reached = reachSql(reach, 'pt.id', values);
        return ctxQuery(
            this.connection,
            ctx,
            `SELECT ${PARTICIPATION} FROM ${PARTICIPATION_FROM} WHERE x."programUuid" = $1
                ${reached ? `AND ${reached}` : ''} ORDER BY x.id DESC LIMIT $2`,
            values,
        );
    }

    participation(
        ctx: RequestContext,
        programUuid: string,
        partnerUuid: string,
    ): Promise<Record<string, unknown> | null> {
        return ctxQuery<Array<Record<string, unknown>>>(
            this.connection,
            ctx,
            `SELECT ${PARTICIPATION} FROM ${PARTICIPATION_FROM} WHERE x."programUuid" = $1 AND x."partnerUuid" = $2
              ORDER BY (x.status <> 'exited') DESC, x.id DESC LIMIT 1`,
            [programUuid, partnerUuid],
        ).then(rows => rows[0] ?? null);
    }

    outsideScope(ctx: RequestContext, programUuid: string, partnerUuid: string): Promise<boolean> {
        const owner = { kind: 'program', uuid: programUuid } as const;
        return this.facts.isOutsideScope(ctx, owner, partnerUuid);
    }

    // The fact comes from the port over the program period, cut at the exit date; no fact means unknown, never zero progress.
    async progress(
        ctx: RequestContext,
        programUuid: string,
        partnerUuid: string,
    ): Promise<ProgramProgress | null> {
        const [row] = await ctxQuery<ProgressRow[]>(
            this.connection,
            ctx,
            `SELECT p.metric, p.scale, p.assortment, p.growth, p.currency, p."settlementInterval", p."periodFrom"::text AS "periodFrom",
                    x.uuid AS "participationUuid", p."periodTo"::text AS "periodTo",
                    LEAST(p."periodTo", COALESCE(x."exitedOn", p."periodTo"))::text AS "factTo", x."goalAmount"::text AS "goalAmount",
                    x."countedFrom"::text AS "countedFrom"
               FROM rebate_program p JOIN rebate_program_participation x ON x."programUuid" = p.uuid
              WHERE p.uuid = $1 AND x."partnerUuid" = $2
              ORDER BY (x.status <> 'exited') DESC, x.id DESC LIMIT 1`,
            [programUuid, partnerUuid],
        );
        if (!row) return null;
        const window = currentWindow(row, row.factTo);
        const fact = await measureRebate(
            this.facts,
            ctx,
            {
                ...row,
                partnerUuid,
                growthBase: row.growth
                    ? ((await this.bases?.stored(
                          ctx,
                          row.participationUuid,
                          window.from,
                          window.to,
                      )) ?? null)
                    : undefined,
            },
            window.from,
            window.to,
            { kind: 'program', uuid: programUuid },
        );
        if (!fact) return null;
        const goal = row.goalAmount === null ? null : Number(row.goalAmount);
        return {
            ...measuredProgress(fact, row.scale, goal),
            factBase: fact.amount,
            dataDate: fact.dataDate,
            assortment: fact.assortment,
            growth: fact.growth,
        };
    }
}
