export { ErpIntegrationPlugin } from './src/erp-integration.plugin';
export { IntegrationOutboxProcessorService } from './src/integration-outbox-processor.service';
export { IntegrationInboxService } from './src/integration-inbox.service';
export { IntegrationInboxProcessorService } from './src/integration-inbox-processor.service';
export { KafkaConsumerService } from './src/kafka-consumer.service';
export { SchemaRegistryClient } from './src/schema-registry.client';
export { IntegrationInboxEvent } from './src/entities/integration-inbox-event.entity';
export { StockOrganizationReadService } from './src/stock-organization-read.service';
export { Manufacturer } from './src/entities/manufacturer.entity';
export { ManufacturerService } from './src/manufacturer.service';
export type { IntegrationInboxEventStatus } from './src/entities/integration-inbox-event.entity';
export { encodeConfluentMessage } from './src/wire-format';
export { BranchStockLocationStrategy } from './src/branch-stock-location.strategy';
export { ALL_INBOUND_STREAMS } from './src/types';
export type {
    ErpIntegrationPluginOptions,
    KafkaConfig,
    KafkaConsumerConfig,
    SchemaRegistryConfig,
    InboundStream,
} from './src/types';
export type { OrderSubmittedPayload } from './src/schemas/order-submitted.schema';
export type {
    ConsistencySourceConfig,
    ConsistencySourceId,
} from './src/consistency/consistency-types';
export {
    classifySyntheticMessage,
    deliverSyntheticMessages,
    drainInbox,
    enqueueSyntheticMessages,
    encodeSyntheticMessage,
} from './src/synthetic-inbox';
export type { SyntheticMessage, SyntheticStream } from './src/synthetic-inbox';
