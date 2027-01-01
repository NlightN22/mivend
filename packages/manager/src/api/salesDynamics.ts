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

export const DYNAMICS_MONTHS = 12;
export const DYNAMICS_WINDOW_MONTHS = DYNAMICS_MONTHS * 2;

// The last 24 whole UTC months (12 shown, 12 for the year-ago comparison), the current one included; `to` is the first day after it.
export function dynamicsWindow(now: Date = new Date()): { from: string; to: string } {
    const start = (offset: number): string =>
        new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1)).toISOString();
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
