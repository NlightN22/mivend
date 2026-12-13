import type { JsonOutboundEventType } from '../outbound-event-types';
import { resolveOutboundSchema } from './contract-schema';
import type { OutboundSchemaSource } from './contract-schema';
import { REBATE_SETTLEMENT_EVENTS_JSON_SCHEMA } from '@nlightn22/event-contracts';
import { ORDER_EVENTS_SCHEMA } from './order-events.schema';

export interface OutboundEventSchema {
    schema: Record<string, unknown>;
    source: OutboundSchemaSource;
}

// One entry per outbound event type this plugin can publish. A new event type is added here
// alongside its own schema file — never inferred at runtime from the payload shape.
export const OUTBOUND_EVENT_SCHEMAS: Record<JsonOutboundEventType, OutboundEventSchema> = {
    'order.confirmed': resolveOutboundSchema('order.confirmed', ORDER_EVENTS_SCHEMA),
    'order.cancel-requested': resolveOutboundSchema('order.cancel-requested', ORDER_EVENTS_SCHEMA),
    'rebate-settlement.ready': resolveOutboundSchema(
        'rebate-settlement.ready',
        REBATE_SETTLEMENT_EVENTS_JSON_SCHEMA as unknown as Record<string, unknown>,
    ),
};
