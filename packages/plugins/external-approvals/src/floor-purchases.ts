export type PurchasePeriodCode = '30d' | '6m';

export interface PurchasePeriodRange {
    code: PurchasePeriodCode;
    from: Date;
    to: Date;
}

export interface ClientPeriodFact {
    code: PurchasePeriodCode;
    from: string;
    to: string;
    amount: number;
    ordersCount: number;
}

export interface ClientPurchasesFact {
    clientUrl?: string;
    periods: ClientPeriodFact[];
}

export interface LinePurchaseFact {
    period: PurchasePeriodCode;
    quantity: number;
    amountKopecks: number;
}

const DAY_MS = 86_400_000;

function monthsBack(end: Date, months: number): Date {
    const target = new Date(end.getTime());
    target.setUTCDate(1);
    target.setUTCMonth(target.getUTCMonth() - months);
    const lastDay = new Date(
        Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0),
    ).getUTCDate();
    target.setUTCDate(Math.min(end.getUTCDate(), lastDay));
    return target;
}

// Both periods end at the start of the day after the request date (exclusive), UTC.
export function purchasePeriods(now: Date): PurchasePeriodRange[] {
    const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
    return [
        { code: '30d', from: new Date(to.getTime() - 30 * DAY_MS), to },
        { code: '6m', from: monthsBack(to, 6), to },
    ];
}

export const isoDate = (date: Date): string => date.toISOString().slice(0, 10);
