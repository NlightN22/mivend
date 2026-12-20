import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { AcceptanceGate } from './rebate-acceptance-gate';
import type { AssortmentTerms } from './rebate-assortment';
import type { GrowthTerms } from './rebate-growth';
import { partnerTakenSql } from './rebate-participant-limit';
import { programLockKey } from './rebate-program-error';
import type { SettlementInterval } from './rebate-periods';
import type { RebateScaleStep, ScaleMethod } from './rebate-scale';

// What money is accrued under: an agreement, or one participation of a mass program. Both book into the same slices and
// settlements; for a participation "agreementUuid" holds the participation uuid and "programUuid" the program.
export type RebateRef =
    | { kind: 'agreement'; uuid: string }
    | { kind: 'participation'; uuid: string; programUuid: string; gate?: AcceptanceGate };

export interface RebateBasis {
    uuid: string;
    version: number;
    programUuid: string | null;
    partnerUuid: string;
    currency: string;
    status: string;
    periodFrom: string;
    periodTo: string;
    exitedOn: string | null;
    countedFrom: string | null;
    settlementInterval: SettlementInterval;
    metric: string;
    scale: RebateScaleStep[];
    scaleMethod: ScaleMethod;
    assortment: AssortmentTerms | null;
    growth: GrowthTerms | null;
    // Effective cap of the cumulative amount: the own limit and, for a program, what is left of its budget.
    limit: number | null;
    unsupportedPolicy: string | null;
}

export const partnerLockKey = (partnerUuid: string): string => `rebate-partner:${partnerUuid}`;

export const rebateLockKey = (agreementUuid: string): string => `rebate-agreement:${agreementUuid}`;

// Participants of one program share its budget, so they are all serialized on the program lock (also held by join and exit).
export const rebateRefLockKey = (ref: RebateRef): string =>
    ref.kind === 'agreement' ? rebateLockKey(ref.uuid) : programLockKey(ref.programUuid);

interface BasisRow extends Omit<RebateBasis, 'limit' | 'unsupportedPolicy'> {
    limitAmount: string | null;
    limitProgram: string | null;
    budgetPolicy: string | null;
}

const AGREEMENT_SQL = `SELECT uuid, version, NULL AS "programUuid", "partnerUuid", currency, status, "periodFrom"::text, "periodTo"::text,
        NULL AS "exitedOn", NULL AS "countedFrom", "settlementInterval", metric, scale, "scaleMethod", assortment, growth, "limitAmount"::text, NULL AS "limitProgram", NULL AS "budgetPolicy"
   FROM rebate_agreement WHERE uuid = $1 LIMIT 1`;

const PARTICIPATION_SQL = `SELECT x.uuid, x."programVersion" AS version, p.uuid AS "programUuid", x."partnerUuid", p.currency, p.status,
        p."periodFrom"::text, p."periodTo"::text, x."exitedOn"::text, x."countedFrom"::text AS "countedFrom", p."settlementInterval", p.metric, p.scale, 'whole-turnover' AS "scaleMethod", p.assortment, NULL AS growth,
        p."limitPerParticipant"::text AS "limitAmount", p."limitProgram"::text, p."budgetPolicy"
   FROM rebate_program_participation x JOIN rebate_program p ON p.uuid = x."programUuid"
  WHERE x.uuid = $1 AND x.status IN ('joined', 'exited') LIMIT 1`;

// Must be called under the lock of the ref: the remaining program budget is read here.
export async function loadRebateBasis(
    connection: TransactionalConnection,
    ctx: RequestContext,
    ref: RebateRef,
): Promise<RebateBasis | null> {
    const [row] = await ctxQuery<BasisRow[]>(
        connection,
        ctx,
        ref.kind === 'agreement' ? AGREEMENT_SQL : PARTICIPATION_SQL,
        [ref.uuid],
    );
    if (!row) return null;
    const { limitAmount, limitProgram, budgetPolicy, ...basis } = row;
    let own = limitAmount === null ? null : Number(limitAmount);
    if (own !== null && basis.programUuid) {
        const [prior] = await ctxQuery<Array<{ taken: string }>>(
            connection,
            ctx,
            `SELECT ${partnerTakenSql('$1', '$2', '$3')}::text AS taken LIMIT 1`,
            [basis.programUuid, basis.partnerUuid, basis.uuid],
        );
        own = Math.max(own - Number(prior.taken), 0);
    }
    if (!basis.programUuid || limitProgram === null || budgetPolicy === 'forecast-only') {
        return { ...basis, limit: own, unsupportedPolicy: null };
    }
    if (budgetPolicy !== 'stop') {
        return { ...basis, limit: own, unsupportedPolicy: budgetPolicy };
    }
    const taken = await budgetTakenByOthers(connection, ctx, basis.programUuid, basis.uuid);
    const room = Math.max(Number(limitProgram) - taken, 0);
    return { ...basis, limit: own === null ? room : Math.min(own, room), unsupportedPolicy: null };
}

// Per participant the larger of accrued and settled: a return lowers the accrual, but what was settled stays spent.
async function budgetTakenByOthers(
    connection: TransactionalConnection,
    ctx: RequestContext,
    programUuid: string,
    participationUuid: string,
): Promise<number> {
    const [row] = await ctxQuery<Array<{ taken: string }>>(
        connection,
        ctx,
        `SELECT COALESCE(SUM(GREATEST(accrued, settled)), 0)::text AS taken FROM (
             SELECT SUM(accrued) AS accrued, SUM(settled) AS settled FROM (
                 SELECT "agreementUuid" AS basis, "amountAccrued" AS accrued, 0 AS settled
                   FROM rebate_accrual_slice WHERE "programUuid" = $1 AND "agreementUuid" <> $2
                 UNION ALL
                 SELECT "agreementUuid", 0, amount + "adjustmentAmount"
                   FROM rebate_settlement WHERE "programUuid" = $1 AND "agreementUuid" <> $2
             ) booked GROUP BY basis
         ) per_participant LIMIT 1`,
        [programUuid, participationUuid],
    );
    return Number(row.taken);
}
