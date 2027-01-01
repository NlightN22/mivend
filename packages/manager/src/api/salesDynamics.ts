import { adminApi } from './client';
import {
    ContractSalesDynamicsDocument,
    CounterpartySalesDynamicsDocument,
    OwnSalesDynamicsDocument,
    PartnerSalesDynamicsDocument,
    type SalesDynamicsCardFieldsFragment,
} from './generated/graphql';

export type SalesDynamicsSubject = 'counterparty' | 'contract' | 'partner' | 'own';
export type SalesDynamicsCard = SalesDynamicsCardFieldsFragment;

export const DYNAMICS_PERIODS = [6, 12] as const;
export const DYNAMICS_MONTHS = 12;
export const DYNAMICS_WINDOW_MONTHS = DYNAMICS_MONTHS * 2;
const BUSINESS_OFFSET_MS = 3 * 3_600_000;

// The current month in the business time zone (UTC+3), as YYYY-MM.
export const businessMonth = (now: Date = new Date()): string =>
    new Date(now.getTime() + BUSINESS_OFFSET_MS).toISOString().slice(0, 7);

// The last 24 whole months (shown period plus the year-ago comparison), the current business month included; `to` is the first day after it.
export function dynamicsWindow(now: Date = new Date()): { from: string; to: string } {
    const local = new Date(now.getTime() + BUSINESS_OFFSET_MS);
    const start = (offset: number): string =>
        new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() + offset, 1)).toISOString();
    return { from: start(1 - DYNAMICS_WINDOW_MONTHS), to: start(1) };
}

export async function fetchSalesDynamics(
    subject: SalesDynamicsSubject,
    id: string,
    brandNames: string[],
): Promise<SalesDynamicsCard> {
    const input = { ...dynamicsWindow(), brandNames };
    if (subject === 'own')
        return (await adminApi(OwnSalesDynamicsDocument, { input })).ownSalesDynamics;
    if (subject === 'counterparty') {
        return (await adminApi(CounterpartySalesDynamicsDocument, { id, input }))
            .counterpartySalesDynamics;
    }
    if (subject === 'contract') {
        return (await adminApi(ContractSalesDynamicsDocument, { id, input })).contractSalesDynamics;
    }
    return (await adminApi(PartnerSalesDynamicsDocument, { id, input })).partnerSalesDynamics;
}

// A percent of null means the compared period had no sales: shown as "no base", never as 0 %.
export function changeParts(change: { delta: string; percent: string | null }): {
    delta: number;
    percent: number | null;
} {
    return {
        delta: Number(change.delta),
        percent: change.percent === null ? null : Number(change.percent),
    };
}
