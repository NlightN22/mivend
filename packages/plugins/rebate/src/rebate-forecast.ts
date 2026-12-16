import { amountIfEnded, type RebateScaleStep } from './rebate-scale';

const DAY_MS = 86_400_000;

function days(from: string, to: string): number {
    return Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS) + 1;
}

export interface RebateForecast {
    forecastTurnover: number;
    forecastBonusAmount: number;
}

// Linear pace: the turnover so far spread over the whole period; null before the period or without turnover or scale.
export function forecastOf(
    scale: RebateScaleStep[],
    turnover: number,
    period: { from: string; to: string },
    today: string,
    limit: number | null,
    alreadySettled: number,
): RebateForecast | null {
    if (scale.length === 0 || turnover <= 0 || today < period.from) return null;
    const elapsed = days(period.from, today < period.to ? today : period.to);
    const forecastTurnover = Math.round((turnover * days(period.from, period.to)) / elapsed);
    return {
        forecastTurnover,
        forecastBonusAmount: amountIfEnded(scale, forecastTurnover, limit, alreadySettled),
    };
}
