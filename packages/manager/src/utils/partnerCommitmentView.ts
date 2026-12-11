import type { PartnerCommitmentSummary } from '../api/partnerCommitments';
import {
    FULFILMENT_VARIANTS,
    type FulfilmentBadgeVariant,
    type FulfilmentKey,
} from './commitmentFulfilment';

export interface PartnerCommitmentView {
    key: FulfilmentKey;
    variant: FulfilmentBadgeVariant;
    percent: number | null;
    evaluatedAt: string | null;
    partial: boolean;
    counts: Array<{ key: 'GRACE' | 'ON_TRACK' | 'BEHIND' | 'CRITICAL' | 'NO_DATA'; n: number }>;
    unreachable: number;
}

// UNKNOWN (unread, stale, not evaluated) reads as "no data" and never as on plan.
export function partnerCommitmentView(summary: PartnerCommitmentSummary): PartnerCommitmentView {
    const key: FulfilmentKey =
        summary.worstState === 'UNKNOWN'
            ? 'NO_DATA'
            : summary.worstState in FULFILMENT_VARIANTS
              ? (summary.worstState as FulfilmentKey)
              : 'NO_DATA';
    const c = summary.counts;
    return {
        key,
        variant: FULFILMENT_VARIANTS[key],
        percent: summary.worstRatio === null ? null : Math.round(Number(summary.worstRatio) * 100),
        evaluatedAt: summary.evaluatedAt ? String(summary.evaluatedAt) : null,
        partial: summary.partiallyVisible,
        counts: [
            { key: 'CRITICAL' as const, n: c.critical },
            { key: 'BEHIND' as const, n: c.behind },
            { key: 'NO_DATA' as const, n: c.unknown },
            { key: 'ON_TRACK' as const, n: c.onTrack },
            { key: 'GRACE' as const, n: c.grace },
        ].filter(item => item.n > 0),
        unreachable: c.unreachable,
    };
}
