import type { RebateProgress } from '../api/rebate';
import type { StatusBadgeVariant } from '@mivend/ui-kit';

export const REBATE_STATUS_VARIANT: Record<string, StatusBadgeVariant> = {
    draft: 'neutral',
    checking: 'info',
    approval: 'info',
    active: 'success',
    suspended: 'warning',
    ended: 'neutral',
};

export const REBATE_TRANSFER_VARIANT: Record<string, StatusBadgeVariant> = {
    not_sent: 'neutral',
    accepted: 'info',
    posted: 'success',
    rejected: 'danger',
};

export interface RebateProgressView {
    ratePercent: number;
    stepLabel: { current: number | null; total: number };
    next: { threshold: number; ratePercent: number; missing: number } | null;
    barPercent: number | null;
    goalPercent: number | null;
}

// The bar runs from the reached step threshold to the next one; the last step has no next and no bar.
export function rebateProgressView(
    progress: Pick<
        RebateProgress,
        | 'nextThreshold'
        | 'nextRatePercent'
        | 'missingToNext'
        | 'currentStep'
        | 'factBase'
        | 'ratePercent'
        | 'goalPercent'
    > & { volumeKg?: number | null },
    scale: ReadonlyArray<{ threshold: number; ratePercent: number }>,
): RebateProgressView {
    const next =
        progress.nextThreshold !== null &&
        progress.nextRatePercent !== null &&
        progress.missingToNext !== null
            ? {
                  threshold: progress.nextThreshold,
                  ratePercent: progress.nextRatePercent,
                  missing: progress.missingToNext,
              }
            : null;
    const from = progress.currentStep === null ? 0 : (scale[progress.currentStep]?.threshold ?? 0);
    const span = next ? next.threshold - from : 0;
    // The steps of a volume document are kilograms.
    const reached = progress.volumeKg ?? progress.factBase;
    const barPercent =
        next && span > 0
            ? Math.max(0, Math.min(100, Math.round(((reached - from) / span) * 100)))
            : null;
    return {
        ratePercent: progress.ratePercent,
        stepLabel: {
            current: progress.currentStep === null ? null : progress.currentStep + 1,
            total: scale.length,
        },
        next,
        barPercent,
        goalPercent: progress.goalPercent,
    };
}
