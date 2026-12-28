import type { CommitmentFulfilmentFieldsFragment } from '../api/generated/graphql';

export type FulfilmentBadgeVariant = 'success' | 'warning' | 'danger' | 'info' | 'neutral';
export type FulfilmentKey = 'NONE' | 'NO_DATA' | 'GRACE' | 'ON_TRACK' | 'BEHIND' | 'CRITICAL';

export interface FulfilmentView {
    key: FulfilmentKey;
    variant: FulfilmentBadgeVariant;
    percent: number | null;
    unreachable: boolean;
    forecastPercent: number | null;
    evaluatedAt: string | null;
}

export const FULFILMENT_VARIANTS: Record<FulfilmentKey, FulfilmentBadgeVariant> = {
    NONE: 'neutral',
    NO_DATA: 'neutral',
    GRACE: 'info',
    ON_TRACK: 'success',
    BEHIND: 'warning',
    CRITICAL: 'danger',
};

function keyOf(state: string): FulfilmentKey {
    if (state === 'UNAVAILABLE' || state === 'STALE') return 'NO_DATA';
    return state in FULFILMENT_VARIANTS ? (state as FulfilmentKey) : 'NO_DATA';
}

// Unread or stale figures are "no data", never 0%; a commitment not judged yet says so.
export function fulfilmentView(
    fact: CommitmentFulfilmentFieldsFragment | null | undefined,
): FulfilmentView {
    if (!fact) {
        return {
            key: 'NONE',
            variant: 'neutral',
            percent: null,
            unreachable: false,
            forecastPercent: null,
            evaluatedAt: null,
        };
    }
    const key = keyOf(fact.state);
    const judged = key !== 'NO_DATA' && fact.ratio !== null;
    return {
        key,
        variant: FULFILMENT_VARIANTS[key],
        percent: judged ? Math.round(Number(fact.ratio) * 100) : null,
        unreachable: key !== 'NO_DATA' && fact.unreachable,
        forecastPercent:
            key === 'NO_DATA' || key === 'GRACE' || !fact.forecastRatio
                ? null
                : Math.round(Number(fact.forecastRatio) * 100),
        evaluatedAt: String(fact.evaluatedAt),
    };
}
