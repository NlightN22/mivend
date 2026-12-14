import { adminApi } from './client';
import { ActingTradingPointsDocument } from './generated/graphql';

export interface ActingTradingPoint {
    id: string;
    name: string;
    address: string;
}

// Only the points the server accepts for an acting session.
export async function fetchActingTradingPoints(
    counterpartyId: string,
): Promise<ActingTradingPoint[]> {
    const { counterparty } = await adminApi(ActingTradingPointsDocument, { counterpartyId });
    return (counterparty?.tradingPoints ?? [])
        .filter(p => p.isActive && p.customerStatus === 'active')
        .map(({ id, name, address }) => ({ id, name, address }));
}
