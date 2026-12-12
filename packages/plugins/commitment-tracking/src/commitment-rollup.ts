export type SummaryState = 'GRACE' | 'ON_TRACK' | 'BEHIND' | 'CRITICAL' | 'UNKNOWN';

export interface StateCounts {
    grace: number;
    onTrack: number;
    behind: number;
    critical: number;
    unreachable: number;
    unknown: number;
}

export const emptyCounts = (): StateCounts => ({
    grace: 0,
    onTrack: 0,
    behind: 0,
    critical: 0,
    unreachable: 0,
    unknown: 0,
});

const JUDGED_STATES = ['ON_TRACK', 'BEHIND', 'CRITICAL'];

// A missing or unread fact counts as unknown; unreachable counts only for a judged commitment.
export function addFact(counts: StateCounts, state: string | null, unreachable: boolean): void {
    if (state === 'GRACE') counts.grace += 1;
    else if (state === 'ON_TRACK') counts.onTrack += 1;
    else if (state === 'BEHIND') counts.behind += 1;
    else if (state === 'CRITICAL') counts.critical += 1;
    else counts.unknown += 1;
    if (unreachable && state !== null && JUDGED_STATES.includes(state)) counts.unreachable += 1;
}

// UNKNOWN (unread, stale or not yet evaluated) ranks above ON_TRACK so a gap in the data never looks healthy.
export function worstState(counts: StateCounts): SummaryState {
    if (counts.critical > 0) return 'CRITICAL';
    if (counts.behind > 0) return 'BEHIND';
    if (counts.unknown > 0) return 'UNKNOWN';
    if (counts.onTrack > 0) return 'ON_TRACK';
    return 'GRACE';
}
