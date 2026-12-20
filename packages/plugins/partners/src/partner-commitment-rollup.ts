import { worstState, type CommitmentShortfallSummary } from '@mivend/plugin-commitment-tracking';

import type { PartnerCommitmentSummaryDto } from './types';

const SEVERITY = ['GRACE', 'ON_TRACK', 'UNKNOWN', 'BEHIND', 'CRITICAL'];

function lowerRatio(a: CommitmentShortfallSummary, b: CommitmentShortfallSummary): boolean {
    return Number(b.worstRatio ?? Infinity) < Number(a.worstRatio ?? Infinity);
}

function worseOf(
    a: CommitmentShortfallSummary,
    b: CommitmentShortfallSummary,
): CommitmentShortfallSummary {
    const gap = SEVERITY.indexOf(b.worstState) - SEVERITY.indexOf(a.worstState);
    return gap > 0 || (gap === 0 && lowerRatio(a, b)) ? b : a;
}

export function rollUpPartner(
    partnerId: number,
    visibleCounterpartyIds: readonly string[],
    openLinks: number,
    byCounterparty: ReadonlyMap<string, CommitmentShortfallSummary>,
): PartnerCommitmentSummaryDto | null {
    const own = visibleCounterpartyIds.flatMap(id => byCounterparty.get(id) ?? []);
    if (own.length === 0) return null;
    const counts = { grace: 0, onTrack: 0, behind: 0, critical: 0, unreachable: 0, unknown: 0 };
    for (const row of own)
        for (const key of Object.keys(counts) as Array<keyof typeof counts>)
            counts[key] += row.counts[key];
    const ratios = own.flatMap(row => (row.worstRatio === null ? [] : [row.worstRatio]));
    const evaluated = own.flatMap(row => (row.evaluatedAt ? [row.evaluatedAt] : []));
    return {
        partnerId,
        worstState: worstState(counts),
        worstCounterpartyId: own.reduce(worseOf).counterpartyId,
        worstRatio: ratios.length ? ratios.reduce((a, b) => (Number(b) < Number(a) ? b : a)) : null,
        counts,
        hasLeftOut: own.some(row => row.hasLeftOut),
        evaluatedAt: evaluated.length
            ? evaluated.reduce((a, b) => (b.getTime() < a.getTime() ? b : a))
            : null,
        counterpartiesWithCommitments: own.length,
        counterpartiesVisible: visibleCounterpartyIds.length,
        partiallyVisible: openLinks > visibleCounterpartyIds.length,
    };
}
