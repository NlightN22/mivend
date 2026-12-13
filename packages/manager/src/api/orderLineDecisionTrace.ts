import { adminApi } from './client';
import {
    OrderLineDecisionTraceDocument,
    type OrderLineDecisionTraceQuery,
} from './generated/graphql';

export type LineDecisionTrace = OrderLineDecisionTraceQuery['orderLineDecisionTrace'][number];
export type TraceCandidate = LineDecisionTrace['candidates'][number];

export async function fetchOrderLineTraces(orderId: string): Promise<LineDecisionTrace[]> {
    return (await adminApi(OrderLineDecisionTraceDocument, { orderId })).orderLineDecisionTrace;
}
