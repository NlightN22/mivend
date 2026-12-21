import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQuery } from 'shared';

import type { AssortmentTerms } from './rebate-assortment';
import type { GrowthTerms } from './rebate-growth';
import { reapplyAfter } from './rebate-client-application';
import { partnerTakenSql } from './rebate-participant-limit';
import type { SettlementInterval } from './rebate-periods';
import { programScope } from './rebate-program-scope';
import type { RebateScaleStep } from './rebate-scale';
import type { RebateScopePort } from './rebate-scope-port';

const MAX_CANDIDATES = 50;
const MAX_OPEN = 20;
const NO_PARTICIPATION = `'00000000-0000-0000-0000-000000000000'::uuid`;

export interface ClientRebateOpenProgram {
    uuid: string;
    number: string;
    currency: string;
    periodFrom: string;
    periodTo: string;
    settlementInterval: SettlementInterval;
    metric: string;
    goalAmount: number | null;
    limitAmount: number | null;
    scale: RebateScaleStep[];
    assortment: AssortmentTerms | null;
    growth: GrowthTerms | null;
    // False: the programme asks a goal per participant, which only a manager sets.
    canApply: boolean;
}

export interface RejoinFacts {
    uuid: string;
    participation: string;
    status: string;
    periodFrom: string;
    periodTo: string;
    goalKind: string;
    joiningModes: string[] | null;
    exitedOn: string | null;
    previousExitDate: string | null;
    declinedAt: Date | null;
}

export interface RejoinOffer {
    canRejoin: boolean;
    rejoinFrom: string | null;
    reapplyAfter: Date | null;
}

const nextDay = (day: string): string =>
    new Date(Date.parse(`${day}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);

export async function isInScope(
    connection: TransactionalConnection,
    ctx: RequestContext,
    scopes: RebateScopePort,
    programUuid: string,
    partnerUuid: string,
): Promise<boolean> {
    const scope = await programScope(connection, ctx, programUuid);
    if (!scope) return false;
    const [partner] = await ctxQuery<Array<{ id: number }>>(
        connection,
        ctx,
        `SELECT id FROM partner WHERE uuid = $1 LIMIT 1`,
        [partnerUuid],
    );
    if (!partner) return false;
    return (await scopes.evaluatePartner(ctx, scope.uuid, partner.id)) === 'matched';
}

// What the join itself would refuse is not offered: a goal agreed per participant needs a manager.
export async function rejoinOffer(
    facts: RejoinFacts,
    today: string,
    inScope: () => Promise<boolean>,
): Promise<RejoinOffer> {
    const none = { canRejoin: false, rejoinFrom: null, reapplyAfter: null };
    const left = facts.participation === 'exited' || facts.participation === 'declined';
    const exit = facts.participation === 'declined' ? facts.previousExitDate : facts.exitedOn;
    const open = facts.status === 'active' && facts.periodTo >= today;
    const selfService =
        !['commitment', 'agreed'].includes(facts.goalKind) &&
        (facts.joiningModes ?? []).includes('manager');
    if (!left || (facts.participation === 'exited' && !exit)) return none;
    if (!open || !selfService || !(await inScope())) return none;
    const counted = today > facts.periodFrom ? today : facts.periodFrom;
    const pause = facts.declinedAt ? reapplyAfter(facts.declinedAt) : null;
    if (pause && pause > new Date()) return { ...none, reapplyAfter: pause };
    if (!exit || counted > exit) return { canRejoin: true, rejoinFrom: null, reapplyAfter: null };
    const from = nextDay(exit);
    return { ...none, rejoinFrom: from <= facts.periodTo ? from : null };
}

// Published running programmes whose participant rules the own partner matches and that its list does not already show.
export async function openPrograms(
    connection: TransactionalConnection,
    ctx: RequestContext,
    scopes: RebateScopePort,
    partnerUuid: string,
): Promise<ClientRebateOpenProgram[]> {
    const rows = await ctxQuery<ClientRebateOpenProgram[]>(
        connection,
        ctx,
        `SELECT p.uuid, p.number, p.currency, p."periodFrom"::text AS "periodFrom", p."periodTo"::text AS "periodTo",
                p."settlementInterval", p.metric, p."goalAmount"::float8 AS "goalAmount", p.scale, p.assortment, p.growth,
                (p."goalKind" NOT IN ('commitment', 'agreed') AND COALESCE(t.definition -> 'joiningModes' @> '"manager"'::jsonb, false)) AS "canApply",
                CASE WHEN p."limitPerParticipant" IS NOT NULL THEN GREATEST(p."limitPerParticipant" - ${partnerTakenSql('p.uuid', '$1::uuid', NO_PARTICIPATION)}, 0) END::float8 AS "limitAmount"
           FROM rebate_program p LEFT JOIN rebate_template t ON t.uuid = p."templateUuid"
          WHERE p.status = 'active' AND p."publishedToClient" AND p."periodTo" >= current_date
            AND NOT EXISTS (SELECT 1 FROM (
                    SELECT x.status, x."publishedToClient" AS shown FROM rebate_program_participation x
                     WHERE x."programUuid" = p.uuid AND x."partnerUuid" = $1::uuid
                     ORDER BY (x.status <> 'exited') DESC, x.id DESC LIMIT 1) latest
                 WHERE latest.status IN ('joined', 'approval', 'declined') OR latest.shown)
          ORDER BY p."periodTo", p.id LIMIT $2`,
        [partnerUuid, MAX_CANDIDATES],
    );
    const result: ClientRebateOpenProgram[] = [];
    for (const row of rows) {
        if (result.length === MAX_OPEN) break;
        if (await isInScope(connection, ctx, scopes, row.uuid, partnerUuid)) result.push(row);
    }
    return result;
}
