import type { PartnerRebateCard } from '../api/partnerRebateCard';

export type MoneyByCurrency = Array<{ currency: string; amount: number }>;

// What the turnover to date would pay at the rate reached now; a forecast, never a settled amount.
export function forecastAmount(
    progress: { factBase: number; ratePercent: number },
    limit: number | null,
): number {
    const ratePpm = Math.round(progress.ratePercent * 10_000);
    const raw = Math.max(0, Math.floor((progress.factBase * ratePpm) / 1_000_000));
    return limit === null ? raw : Math.min(raw, limit);
}

function byCurrency(rows: MoneyByCurrency): MoneyByCurrency {
    const sums = new Map<string, number>();
    for (const r of rows) sums.set(r.currency, (sums.get(r.currency) ?? 0) + r.amount);
    return [...sums].map(([currency, amount]) => ({ currency, amount }));
}

// A growth agreement shows no rate or amount until its base is fixed after the interval.
export const growthPending = (progress: { growth?: { state: string } | null }): boolean =>
    !!progress.growth && progress.growth.state !== 'fixed';

export const isOpenAgreement = (status: string): boolean => status !== 'ended';

export function cardTotals(card: PartnerRebateCard): {
    forecast: MoneyByCurrency;
    confirmed: MoneyByCurrency;
} {
    const open = card.agreements.filter(a => isOpenAgreement(a.agreement.status));
    const forecast: MoneyByCurrency = [];
    for (const a of open) {
        if (a.progress && !growthPending(a.progress))
            forecast.push({
                currency: a.agreement.currency,
                amount: forecastAmount(a.progress, a.agreement.limitAmount ?? null),
            });
    }
    for (const p of card.programs) {
        if (p.progress)
            forecast.push({
                currency: p.currency,
                amount: forecastAmount(p.progress, p.limitPerParticipant ?? null),
            });
    }
    return {
        forecast: byCurrency(forecast),
        confirmed: byCurrency(
            open.map(a => ({ currency: a.agreement.currency, amount: a.confirmedAmount })),
        ),
    };
}
