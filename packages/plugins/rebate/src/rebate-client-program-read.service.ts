import { partnerTakenSql } from './rebate-participant-limit';
import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { AssortmentProgress, AssortmentTerms } from './rebate-assortment';
import { clientGrowth, type ClientGrowthProgress } from './rebate-client-read.service';
import type { GrowthTerms } from './rebate-growth';
import { clientPartnerUuid } from './rebate-client-partner';
import {
    isInScope,
    openPrograms,
    rejoinOffer,
    type ClientRebateOpenProgram,
    type RejoinFacts,
} from './rebate-client-program-offer';
import { settlementPeriodEnd, type SettlementInterval } from './rebate-periods';
import { RebateProgramReadService } from './rebate-program-read.service';
import type { RebateScaleStep } from './rebate-scale';
import { RebateScopePort } from './rebate-scope-port';

const MAX_PROGRAMS = 20;
const MAX_SETTLEMENTS = 12;

export interface ClientRebateProgramProgress {
    ratePercent: number;
    currentStep: number | null;
    nextStep: number | null;
    factAmount: number;
    nextRatePercent: number | null;
    missingToNext: number | null;
    goalPercent: number | null;
    dataDate: Date;
    volumeKg: number | null;
    unweighedAmount: number | null;
    assortment: AssortmentProgress | null;
    growth: ClientGrowthProgress | null;
}

export interface ClientRebateProgram {
    uuid: string;
    number: string;
    status: string;
    currency: string;
    periodFrom: string;
    periodTo: string;
    settlementInterval: SettlementInterval;
    goalAmount: number | null;
    limitAmount: number | null;
    started: boolean;
    deadline: string;
    assortment: AssortmentTerms | null;
    growth: GrowthTerms | null;
    requiresAcceptance: boolean;
    termsVersion: number;
    acceptedTermsVersion: number | null;
    needsAcceptance: boolean;
    progress: ClientRebateProgramProgress | null;
    metric: string;
    scale: RebateScaleStep[];
    // The latest participation: joined, approval, declined or exited.
    participation: string;
    exitedOn: string | null;
    canRejoin: boolean;
    rejoinFrom: string | null;
    reapplyAfter: Date | null;
    settlements: Array<Record<string, unknown>>;
}

type Row = Omit<
    ClientRebateProgram,
    | 'started'
    | 'deadline'
    | 'progress'
    | 'needsAcceptance'
    | 'canRejoin'
    | 'rejoinFrom'
    | 'reapplyAfter'
    | 'settlements'
> &
    Omit<RejoinFacts, 'participation'>;

// Published programmes with a published participation of the own partner, for a year after their end; budget and other
// participants never leave the server.
@Injectable()
export class RebateClientProgramReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly programs: RebateProgramReadService,
        private readonly scopes: RebateScopePort,
    ) {}

    async open(ctx: RequestContext): Promise<ClientRebateOpenProgram[]> {
        const partner = await clientPartnerUuid(this.connection, ctx);
        return partner ? openPrograms(this.connection, ctx, this.scopes, partner) : [];
    }

    async list(ctx: RequestContext): Promise<ClientRebateProgram[]> {
        const partner = await clientPartnerUuid(this.connection, ctx);
        if (!partner) return [];
        const rows = await ctxQuery<Row[]>(
            this.connection,
            ctx,
            `SELECT p.uuid, p.number, p.status, p.currency, p."periodFrom"::text AS "periodFrom", p."periodTo"::text AS "periodTo",
                    p."settlementInterval", p.metric, p.scale, p.assortment, p.growth, p."goalKind", t.definition -> 'joiningModes' AS "joiningModes",
                    x.status AS participation, x."exitedOn"::text AS "exitedOn", x."previousExitDate"::text AS "previousExitDate",
                    CASE WHEN x.status = 'declined' THEN x."updatedAt" END AS "declinedAt",
                    x."goalAmount"::float8 AS "goalAmount",
                    CASE WHEN p."limitPerParticipant" IS NOT NULL THEN GREATEST(p."limitPerParticipant" - ${partnerTakenSql('p.uuid', 'x."partnerUuid"', 'x.uuid')}, 0) END::float8 AS "limitAmount", p."requiresAcceptance", p.version AS "termsVersion",
                    (SELECT max(a."termsVersion") FROM rebate_program_acceptance a
                      WHERE a."programUuid" = p.uuid AND a."partnerUuid" = x."partnerUuid") AS "acceptedTermsVersion"
               FROM rebate_program p
               JOIN LATERAL (SELECT * FROM rebate_program_participation l WHERE l."programUuid" = p.uuid AND l."partnerUuid" = $1
                              ORDER BY (l.status <> 'exited') DESC, l.id DESC LIMIT 1) x ON true
               LEFT JOIN rebate_template t ON t.uuid = p."templateUuid"
              WHERE p.uuid IN (SELECT "programUuid" FROM rebate_program_participation WHERE "partnerUuid" = $1)
                AND p.status IN ('active', 'suspended', 'ended')
                AND p."publishedToClient" AND x."publishedToClient" AND p."periodTo" >= current_date - 365
              ORDER BY (p.status = 'ended' OR p."periodTo" < current_date), p."periodTo", p.id LIMIT $2`,
            [partner, MAX_PROGRAMS],
        );
        const today = new Date().toISOString().slice(0, 10);
        const result: ClientRebateProgram[] = [];
        for (const { goalKind, joiningModes, previousExitDate, declinedAt, ...row } of rows) {
            const started = row.periodFrom <= today;
            const joined = row.participation === 'joined';
            const running = row.status !== 'ended' && row.periodTo >= today;
            const offer = await rejoinOffer(
                { ...row, goalKind, joiningModes, previousExitDate, declinedAt },
                today,
                () => isInScope(this.connection, ctx, this.scopes, row.uuid, partner),
            );
            result.push({
                ...row,
                ...offer,
                needsAcceptance:
                    joined &&
                    running &&
                    row.requiresAcceptance &&
                    row.acceptedTermsVersion !== row.termsVersion,
                started,
                deadline: settlementPeriodEnd(
                    row.periodFrom,
                    row.periodTo,
                    row.settlementInterval,
                    today < row.periodTo ? today : row.periodTo,
                ),
                progress: joined && started ? await this.progress(ctx, row.uuid, partner) : null,
                settlements: await this.settlements(ctx, row.uuid, partner),
            });
        }
        return result;
    }

    private settlements(
        ctx: RequestContext,
        programUuid: string,
        partnerUuid: string,
    ): Promise<Array<Record<string, unknown>>> {
        return ctxQuery(
            this.connection,
            ctx,
            `SELECT s.uuid, s.number, s."periodFrom"::text, s."periodTo"::text, (s.amount + s."adjustmentAmount")::float8 AS amount,
                    CASE WHEN s."erpTransferStatus" = 'posted' THEN 'posted' ELSE 'calculated' END AS status
               FROM rebate_settlement s JOIN rebate_program_participation x ON x.uuid = s."agreementUuid"
              WHERE s."programUuid" = $1 AND x."partnerUuid" = $2 AND x."publishedToClient"
                AND s.status <> 'returned' AND s.kind = 'regular'
              ORDER BY s."periodTo" DESC LIMIT $3`,
            [programUuid, partnerUuid, MAX_SETTLEMENTS],
        );
    }

    private async progress(
        ctx: RequestContext,
        programUuid: string,
        partnerUuid: string,
    ): Promise<ClientRebateProgramProgress | null> {
        const p = await this.programs.progress(ctx, programUuid, partnerUuid);
        if (!p) return null;
        return {
            ratePercent: p.ratePercent,
            currentStep: p.currentStep,
            nextStep: p.nextStep,
            factAmount: p.factBase,
            nextRatePercent: p.nextRatePercent,
            missingToNext: p.missingToNext,
            goalPercent: p.goalPercent,
            dataDate: p.dataDate,
            volumeKg: p.volumeKg,
            unweighedAmount: p.unweighedAmount,
            assortment: p.assortment,
            growth: clientGrowth(p.growth ?? null),
        };
    }
}
