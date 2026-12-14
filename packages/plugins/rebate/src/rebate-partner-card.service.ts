import { Injectable } from '@nestjs/common';
import { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import { RebateFactPort } from './rebate-fact-source';
import { programScopeUuid } from './rebate-program-scope';
import { progressOf, type RebateProgress, type RebateScaleStep } from './rebate-scale';
import { RebateReadService } from './rebate-read.service';
import { RebateScopePort } from './rebate-scope-port';

const TAKE = 20;

type CardProgress = (RebateProgress & { factBase: number; dataDate: Date }) | null;

export type ProgramCheck =
    | 'matched'
    | 'not_matched'
    | 'unknown'
    | 'scope_missing'
    | 'mode_not_allowed'
    | 'not_open';

interface ParticipationRow {
    programUuid: string;
    number: string;
    status: string;
    currency: string;
    periodFrom: string;
    periodTo: string;
    factTo: string;
    scale: RebateScaleStep[];
    limitPerParticipant: number | null;
    goalAmount: number | null;
    joinedAt: Date;
    participationStatus: string;
    exitedOn: string | null;
}

const OPEN_PROGRAM = `p.status = 'active' AND p."periodTo" >= current_date
    AND NOT EXISTS (SELECT 1 FROM rebate_program_participation x WHERE x."programUuid" = p.uuid AND x."partnerUuid" = $1)`;

// Everything the partner card shows about rebates, in a fixed number of queries whatever the partner holds.
@Injectable()
export class RebatePartnerCardService {
    constructor(
        private readonly connection: TransactionalConnection,
        private readonly reads: RebateReadService,
        private readonly facts: RebateFactPort,
        private readonly scopes: RebateScopePort,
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
            this.availablePrograms(ctx, partnerUuid),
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
        const scopeUuid = await programScopeUuid(this.connection, ctx, programUuid);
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
            factDataDate: Date;
        }>(
            ctx,
            `SELECT DISTINCT ON ("agreementUuid") "agreementUuid", "factBase"::float8 AS "factBase", "factDataDate"
               FROM rebate_accrual_slice WHERE "agreementUuid" = ANY($1::uuid[]) AND kind = 'accrual'
              ORDER BY "agreementUuid", "sliceTo" DESC, id DESC`,
            [uuids],
        );
        const sums = await this.query<{ agreementUuid: string; amount: number }>(
            ctx,
            `SELECT "agreementUuid", SUM(amount)::float8 AS amount FROM rebate_settlement
              WHERE "agreementUuid" = ANY($1::uuid[]) AND "erpTransferStatus" <> 'rejected' GROUP BY "agreementUuid"`,
            [uuids],
        );
        const slice = new Map(slices.map(s => [s.agreementUuid, s]));
        const confirmed = new Map(sums.map(s => [s.agreementUuid, s.amount]));
        return rows.map(agreement => {
            const fact = slice.get(String(agreement.uuid));
            const goal = agreement.goalAmount === null ? null : Number(agreement.goalAmount);
            const progress: CardProgress = fact
                ? {
                      ...progressOf(agreement.scale as RebateScaleStep[], fact.factBase, goal),
                      factBase: fact.factBase,
                      dataDate: fact.factDataDate,
                  }
                : null;
            return {
                agreement,
                progress,
                confirmedAmount: confirmed.get(String(agreement.uuid)) ?? 0,
            };
        });
    }

    // The fact is one port call per distinct period and currency, never one per row.
    private async programs(ctx: RequestContext, partnerUuid: string): Promise<unknown[]> {
        const rows = await this.query<ParticipationRow>(
            ctx,
            `SELECT p.uuid AS "programUuid", p.number, p.status, p.currency, p."periodFrom"::text AS "periodFrom",
                    p."periodTo"::text AS "periodTo", LEAST(p."periodTo", COALESCE(x."exitedOn", p."periodTo"))::text AS "factTo",
                    p.scale, p."limitPerParticipant"::float8 AS "limitPerParticipant", x."goalAmount"::float8 AS "goalAmount",
                    x."joinedAt", x.status AS "participationStatus", x."exitedOn"::text AS "exitedOn"
               FROM rebate_program_participation x JOIN rebate_program p ON p.uuid = x."programUuid"
              WHERE x."partnerUuid" = $1 ORDER BY (x.status = 'joined') DESC, x.id DESC LIMIT $2`,
            [partnerUuid, TAKE],
        );
        const facts = new Map<string, ReturnType<RebateFactPort['turnover']>>();
        return Promise.all(
            rows.map(async row => {
                const live = row.participationStatus === 'joined' && row.status !== 'ended';
                if (!live) return { ...row, progress: null };
                const key = `${row.currency}|${row.periodFrom}|${row.factTo}`;
                const read =
                    facts.get(key) ??
                    this.facts.turnover(ctx, partnerUuid, row.currency, row.periodFrom, row.factTo);
                facts.set(key, read);
                const fact = await read;
                const progress: CardProgress = fact
                    ? {
                          ...progressOf(row.scale, fact.amount, row.goalAmount),
                          factBase: fact.amount,
                          dataDate: fact.dataDate,
                      }
                    : null;
                return { ...row, progress };
            }),
        );
    }

    private availablePrograms(ctx: RequestContext, partnerUuid: string): Promise<unknown[]> {
        return this.query(
            ctx,
            `SELECT p.uuid AS "programUuid", p.number, p.currency, p."periodFrom"::text AS "periodFrom",
                    p."periodTo"::text AS "periodTo", p.scale, p."goalAmount"::float8 AS "goalAmount"
               FROM rebate_program p WHERE ${OPEN_PROGRAM} ORDER BY p."periodTo", p.id LIMIT $2`,
            [partnerUuid, TAKE],
        );
    }

    private async settlements(ctx: RequestContext, partnerUuid: string): Promise<unknown[]> {
        const rows = await this.query<
            Record<string, unknown> & { agreementNumber: string; currency: string }
        >(
            ctx,
            `SELECT s.uuid, s.number, s."agreementUuid", s."periodFrom"::text AS "periodFrom", s."periodTo"::text AS "periodTo",
                    s."factBase"::float8 AS "factBase", s."ratePercent"::float8 AS "ratePercent",
                    s."settledBefore"::float8 AS "settledBefore", s.amount::float8 AS amount, s.status, s."erpTransferStatus",
                    a.number AS "agreementNumber", a.currency
               FROM rebate_settlement s JOIN rebate_agreement a ON a.uuid = s."agreementUuid"
              WHERE a."partnerUuid" = $1 ORDER BY s."periodTo" DESC, s.id DESC LIMIT $2`,
            [partnerUuid, TAKE],
        );
        return rows.map(({ agreementNumber, currency, ...settlement }) => ({
            settlement,
            agreementNumber,
            currency,
        }));
    }
}
