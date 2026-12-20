import { partnerTakenSql } from './rebate-participant-limit';
import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { AssortmentProgress, AssortmentTerms } from './rebate-assortment';
import { clientPartnerUuid } from './rebate-client-partner';
import { settlementPeriodEnd, type SettlementInterval } from './rebate-periods';
import { RebateProgramReadService } from './rebate-program-read.service';

const MAX_PROGRAMS = 20;

export interface ClientRebateProgramProgress {
    ratePercent: number;
    factAmount: number;
    nextRatePercent: number | null;
    missingToNext: number | null;
    goalPercent: number | null;
    dataDate: Date;
    volumeKg: number | null;
    unweighedAmount: number | null;
    assortment: AssortmentProgress | null;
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
    requiresAcceptance: boolean;
    termsVersion: number;
    acceptedTermsVersion: number | null;
    needsAcceptance: boolean;
    progress: ClientRebateProgramProgress | null;
}

// Running, published programs the own partner has joined with a published participation; program terms, budget and other participants never leave the server.
@Injectable()
export class RebateClientProgramReadService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly programs: RebateProgramReadService,
    ) {}

    async list(ctx: RequestContext): Promise<ClientRebateProgram[]> {
        const partner = await clientPartnerUuid(this.connection, ctx);
        if (!partner) return [];
        const rows = await ctxQuery<
            Array<
                Omit<ClientRebateProgram, 'started' | 'deadline' | 'progress' | 'needsAcceptance'>
            >
        >(
            this.connection,
            ctx,
            `SELECT p.uuid, p.number, p.status, p.currency, p."periodFrom"::text AS "periodFrom", p."periodTo"::text AS "periodTo",
                    p."settlementInterval", p.assortment, x."goalAmount"::float8 AS "goalAmount",
                    CASE WHEN p."limitPerParticipant" IS NOT NULL THEN GREATEST(p."limitPerParticipant" - ${partnerTakenSql('p.uuid', 'x."partnerUuid"', 'x.uuid')}, 0) END::float8 AS "limitAmount", p."requiresAcceptance", p.version AS "termsVersion",
                    (SELECT max(a."termsVersion") FROM rebate_program_acceptance a
                      WHERE a."programUuid" = p.uuid AND a."partnerUuid" = x."partnerUuid") AS "acceptedTermsVersion"
               FROM rebate_program_participation x JOIN rebate_program p ON p.uuid = x."programUuid"
              WHERE x."partnerUuid" = $1 AND x.status = 'joined' AND p.status IN ('active', 'suspended')
                AND p."publishedToClient" AND x."publishedToClient" AND p."periodTo" >= current_date
              ORDER BY p."periodTo", p.id LIMIT $2`,
            [partner, MAX_PROGRAMS],
        );
        const today = new Date().toISOString().slice(0, 10);
        const result: ClientRebateProgram[] = [];
        for (const row of rows) {
            const started = row.periodFrom <= today;
            result.push({
                ...row,
                needsAcceptance:
                    row.requiresAcceptance && row.acceptedTermsVersion !== row.termsVersion,
                started,
                deadline: settlementPeriodEnd(
                    row.periodFrom,
                    row.periodTo,
                    row.settlementInterval,
                    today,
                ),
                progress: started ? await this.progress(ctx, row.uuid, partner) : null,
            });
        }
        return result.sort((a, b) => a.deadline.localeCompare(b.deadline));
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
            factAmount: p.factBase,
            nextRatePercent: p.nextRatePercent,
            missingToNext: p.missingToNext,
            goalPercent: p.goalPercent,
            dataDate: p.dataDate,
            volumeKg: p.volumeKg,
            unweighedAmount: p.unweighedAmount,
            assortment: p.assortment,
        };
    }
}
