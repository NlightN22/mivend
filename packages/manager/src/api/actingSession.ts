import { adminApi } from './client';
import { OrderReadinessDocument, StartActingSessionDocument } from './generated/graphql';

export function actingStorefrontUrl(storefrontUrl: string, ticket: string): string {
    return `${storefrontUrl.replace(/\/+$/, '')}/acting#ticket=${encodeURIComponent(ticket)}`;
}

export async function startActingSession(
    counterpartyId: string,
    tradingPointId: string | null = null,
): Promise<string> {
    const { startActingSession: started } = await adminApi(StartActingSessionDocument, {
        counterpartyId,
        tradingPointId,
    });
    return actingStorefrontUrl(started.storefrontUrl, started.ticket);
}

export interface ReadinessItem {
    code: string;
    severity: 'error' | 'warning';
    subject: string | null;
}

export interface OrderReadinessResult {
    ready: boolean;
    items: ReadinessItem[];
}

export async function fetchOrderReadiness(
    counterpartyId: string,
    tradingPointId: string | null = null,
): Promise<OrderReadinessResult> {
    const { orderReadiness } = await adminApi(OrderReadinessDocument, {
        counterpartyId,
        tradingPointId,
    });
    return {
        ready: orderReadiness.ready,
        items: orderReadiness.items.map(i => ({
            code: i.code,
            severity: i.severity === 'error' ? 'error' : 'warning',
            subject: i.subject ?? null,
        })),
    };
}
