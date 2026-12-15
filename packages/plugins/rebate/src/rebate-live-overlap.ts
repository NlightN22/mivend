import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { ctxQueryBounded } from 'shared';

import type { RebateFactPort } from './rebate-fact-source';
import { scopesApart } from './rebate-scope-overlap';
import type { RebateScopeOwner } from './rebate-turnover-filter';

export const LIVE_REBATE_CEILING = 500;

export interface LiveRebateSubject {
    owner: RebateScopeOwner;
    partnerUuid: string;
    periodFrom: string;
    periodTo: string;
}

interface Candidate {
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

// Interim guard against paying twice (#503); more live rebates than the ceiling refuse with QueryTooLargeError, never a partial check: number of a live rebate of the partner that overlaps in period, goods and counterparties.
export async function overlappingRebate(
    connection: TransactionalConnection,
    ctx: RequestContext,
    facts: RebateFactPort,
    subject: LiveRebateSubject,
): Promise<string | null> {
    const rows = await ctxQueryBounded<Candidate>(
        connection,
        ctx,
        CANDIDATES_SQL,
        [subject.partnerUuid, subject.periodFrom, subject.periodTo],
        LIVE_REBATE_CEILING,
    );
    const others = rows.filter(
        r => !(r.kind === subject.owner.kind && r.uuid === subject.owner.uuid),
    );
    if (others.length === 0) return null;
    const own = await facts.scopeFilter(ctx, subject.owner, subject.partnerUuid);
    for (const other of others) {
        const theirs = await facts.scopeFilter(
            ctx,
            { kind: other.kind, uuid: other.uuid },
            subject.partnerUuid,
        );
        if (!scopesApart(own, theirs)) return other.number;
    }
    return null;
}
