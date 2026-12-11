export type SummaryState = 'GRACE' | 'ON_TRACK' | 'BEHIND' | 'CRITICAL' | 'UNKNOWN';

export interface StateCounts {
    grace: number;
    onTrack: number;
    behind: number;
    critical: number;
    unreachable: number;
    unknown: number;
}

// UNKNOWN (unread, stale or not yet evaluated) ranks above ON_TRACK so a gap in the data never looks healthy.
export function worstState(counts: StateCounts): SummaryState {
    if (counts.critical > 0) return 'CRITICAL';
    if (counts.behind > 0) return 'BEHIND';
    if (counts.unknown > 0) return 'UNKNOWN';
    if (counts.onTrack > 0) return 'ON_TRACK';
    return 'GRACE';
}
