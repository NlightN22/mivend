import type { InboundErrorRow } from 'shared';

import type { IntegrationInboxEvent } from './entities/integration-inbox-event.entity';
import { streamToAggregateType } from './stream-aggregate-type';

export const ERP_SOURCE = 'erp';

export function toInboundErrorRow(e: IntegrationInboxEvent): InboundErrorRow {
    return {
        id: String(e.id),
        source: ERP_SOURCE,
        stream: e.stream,
        entityId: e.entityId,
        status: e.status,
        attempts: e.attempts,
        firstFailedAt: e.firstFailedAt,
        lastError: e.lastError,
        updatedAt: e.updatedAt,
        outcome: e.outcome,
        outcomeReason: e.outcomeReason,
        replayable:
            e.status === 'failed' && streamToAggregateType(e.stream) !== null && !e.undecodable,
        dismissable: e.status === 'failed',
    };
}
