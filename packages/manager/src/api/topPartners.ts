import { adminApi } from './client';
import { OwnTopPartnersDocument, type OwnTopPartnersQuery } from './generated/graphql';
import { businessMonth, DYNAMICS_MONTHS } from './salesDynamics';

export type TopPartners = OwnTopPartnersQuery['ownTopPartners'];
export type TopPartnersCurrency = TopPartners['currencies'][number];

// The last 12 whole months, the current business month included; `to` is the first day after it.
export function topPartnersWindow(now: Date = new Date()): { from: string; to: string } {
    const [year, month] = businessMonth(now).split('-').map(Number);
    const start = (offset: number): string =>
        new Date(Date.UTC(year, month - 1 + offset, 1)).toISOString();
    return { from: start(1 - DYNAMICS_MONTHS), to: start(1) };
}

export async function fetchTopPartners(): Promise<TopPartners> {
    return (await adminApi(OwnTopPartnersDocument, { input: topPartnersWindow() })).ownTopPartners;
}
