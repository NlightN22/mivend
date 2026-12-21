import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import type { RebateFactPort } from './rebate-fact-source';
import { overlapCovered } from './overlap/rebate-overlap-coverage';
import { scopesApart } from './rebate-scope-overlap';
import type { RebateScopeOwner } from './rebate-turnover-filter';

export const LIVE_REBATE_CEILING = 500;

export interface LiveRebateSubject {
    owner: RebateScopeOwner;
    partnerUuid: string;
    periodFrom: string;
    periodTo: string;
    // The agreement the subject replaces: it ends before the subject starts.
    replaced?: string | null;
}

export interface LiveRebate {
    kind: 'agreement' | 'program';
    uuid: string;
    number: string;
}

// Other rebates of the partner in force or in approval; a participation counts through its program.
const CANDIDATES_SQL = `SELECT 'agreement' AS kind, a.uuid, a.number FROM rebate_agreement a
     WHERE a."partnerUuid" = $1 AND a.status IN ('approval', 'active', 'suspended')
       AND daterange(a."periodFrom", a."periodTo", '[]') && daterange($2::date, $3::date, '[]')
    UNION ALL
    SELECT 'program', p.uuid, p.number FROM rebate_program_participation x JOIN rebate_program p ON p.uuid = x."programUuid"
     WHERE x."partnerUuid" = $1 AND x.status = 'joined' AND p.status IN ('active', 'suspended')
       AND daterange(p."periodFrom", p."periodTo", '[]') && daterange($2::date, $3::date, '[]')
    ORDER BY number`;

// Every other live rebate of the partner that overlaps in period, goods and counterparties; more than the ceiling refuses with QueryTooLargeError, never a partial check.
export async function overlappingRebates(
    connection: TransactionalConnection,
    ctx: RequestContext,
    facts: RebateFactPort,
    subject: LiveRebateSubject,
): Promise<LiveRebate[]> {
    const rows = await ctxQueryBounded<LiveRebate>(
        connection,
        ctx,
        CANDIDATES_SQL,
        [subject.partnerUuid, subject.periodFrom, subject.periodTo],
        LIVE_REBATE_CEILING,
    );
    const others = rows.filter(
        r =>
            !(r.kind === subject.owner.kind && r.uuid === subject.owner.uuid) &&
            r.uuid !== subject.replaced,
    );
    if (others.length === 0) return [];
    const own = await facts.scopeFilter(ctx, subject.owner, subject.partnerUuid);
    const clashes: LiveRebate[] = [];
    for (const other of others) {
        const theirs = await facts.scopeFilter(
            ctx,
            { kind: other.kind, uuid: other.uuid },
            subject.partnerUuid,
        );
        if (!scopesApart(own, theirs)) clashes.push(other);
    }
    return clashes;
}

// The guard against paying twice: number of an overlapping live rebate that no approved overlap holds together with the subject, or null.
export async function overlappingRebate(
    connection: TransactionalConnection,
    ctx: RequestContext,
    facts: RebateFactPort,
    subject: LiveRebateSubject,
): Promise<string | null> {
    const clashes = await overlappingRebates(connection, ctx, facts, subject);
    for (const clash of clashes) {
        if (!(await overlapCovered(connection, ctx, subject.partnerUuid, subject.owner, clash))) {
            return clash.number;
        }
    }
    return null;
}

// Agreements of the partner with the same metric and an overlapping period: a clash whatever their goods are.
export async function sameMetricRebates(
    connection: TransactionalConnection,
    ctx: RequestContext,
    agreementUuid: string,
): Promise<LiveRebate[]> {
    return ctxQueryBounded<LiveRebate>(
        connection,
        ctx,
        `SELECT 'agreement' AS kind, o.uuid, o.number FROM rebate_agreement a JOIN rebate_agreement o ON o."partnerUuid" = a."partnerUuid" AND o.metric = a.metric
             AND o.uuid <> a.uuid AND o.status IN ('approval', 'active', 'suspended')
             AND daterange(o."periodFrom", o."periodTo", '[]') && daterange(a."periodFrom", a."periodTo", '[]')
          WHERE a.uuid = $1 ORDER BY o.number`,
        [agreementUuid],
        LIVE_REBATE_CEILING,
    );
}
