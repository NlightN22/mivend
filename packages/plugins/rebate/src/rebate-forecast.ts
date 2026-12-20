import {
    amountFor,
    amountIfEnded,
    scaleAmount,
    type RebateScaleStep,
    type ScaleMethod,
} from './rebate-scale';

const DAY_MS = 86_400_000;

function days(from: string, to: string): number {
    return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
}

const MIN_ELAPSED_DAYS = 14;
const MIN_ELAPSED_SHARE = 0.1;

export function forecastMinDays(totalDays: number): number {
    return Math.max(1, Math.min(MIN_ELAPSED_DAYS, Math.ceil(totalDays * MIN_ELAPSED_SHARE)));
}

export interface RebateForecast {
    forecastTurnover: number;
    forecastBonusAmount: number;
}

// Linear pace: the turnover so far spread over the whole period; null before the period, without turnover or scale, or before enough of the period has passed.
export function forecastOf(
    scale: RebateScaleStep[],
    turnover: number,
    period: { from: string; to: string },
    today: string,
    limit: number | null,
    alreadySettled: number,
    method: ScaleMethod,
): RebateForecast | null {
    if (scale.length === 0 || turnover <= 0 || today < period.from) return null;
    const total = days(period.from, period.to);
    const elapsed = days(period.from, today < period.to ? today : period.to);
    if (elapsed < forecastMinDays(total)) return null;
    const forecastTurnover = Math.round((turnover * total) / elapsed);
    return {
        forecastTurnover,
        forecastBonusAmount: amountIfEnded(scale, forecastTurnover, limit, alreadySettled, method),
    };
}

// What the turnover to date pays as it stands, capped by the limit. A zero progress rate (unmet condition, below the first step) pays nothing.
export function amountToDate(
    scale: RebateScaleStep[],
    progress: { factBase: number; ratePercent: number },
    limit: number | null,
    method: ScaleMethod,
): number {
    if (progress.ratePercent <= 0) return 0;
    const raw =
        method === 'progressive'
            ? scaleAmount(scale, progress.factBase, method)
            : amountFor(progress.factBase, progress.ratePercent);
    return limit === null ? raw : Math.min(raw, limit);
}
