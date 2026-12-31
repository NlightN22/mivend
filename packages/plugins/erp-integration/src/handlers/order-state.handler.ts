import { Injectable } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import {
    ExternalOrderService,
    OrderEventVersionService,
    OrderStatusReferenceService,
} from '@mivend/plugin-erp-order';
import type { OrderBatchState, OrderStatusDictionary } from '@mivend/plugin-erp-order';
import { isNewerVersion } from 'shared';
import {
    ReservationOrderStateSyncService,
    UnknownOrderUuidError,
} from '@mivend/plugin-reservation';

import { MissingDependencyError } from '../types';
import { orderStateFacts, paidAmountMinor } from './external-order-input';
import { inboundApplied, inboundNoop } from './inbound-stream-handler';
import type {
    BatchInboundItem,
    BatchInboundResult,
    BatchInboundStreamHandler,
    InboundOutcome,
} from './inbound-stream-handler';
import { OrderLineResolver } from './order-line-resolver';
import { parseTimestamp } from './settlement-payload';
import { RETENTION_SKIP_REASON } from './order-skip-reasons';
import { SkippedOrderLookup } from './skipped-order.lookup';

// Reads done once for a whole batch instead of once per event.
interface BatchReads {
    dictionary: OrderStatusDictionary;
    states: Map<string, OrderBatchState>;
    skipped: Set<string>;
}

// Applies erp.order-state.events.v1: the values derived from an order's linked documents and register sets.
// A value the event leaves out was not computed and never clears a stored one.
@Injectable()
export class OrderStateStreamHandler implements BatchInboundStreamHandler {
    constructor(
        private readonly reservationOrderState: ReservationOrderStateSyncService,
        private readonly externalOrderService: ExternalOrderService,
        private readonly lineResolver: OrderLineResolver,
        private readonly statusReference: OrderStatusReferenceService,
        private readonly orderVersions: OrderEventVersionService,
        private readonly skippedOrders: SkippedOrderLookup,
    ) {}

    // Same per-event semantics as apply(); lookups, the dictionary and the version writes are shared by the batch.
    async applyBatch(
        ctx: RequestContext,
        items: BatchInboundItem[],
    ): Promise<BatchInboundResult[]> {
        const ids = [...new Set(items.map(item => item.entityId))];
        await this.orderVersions.lockBatch(ctx, ids);
        const states = await this.orderVersions.loadBatch(ctx, 'order-state', ids);
        const unstored = ids.filter(id => !states.has(id));
        const reads: BatchReads = {
            dictionary: await this.statusReference.dictionary(ctx),
            states,
            skipped: await this.skippedOrders.skippedAsExpired(ctx, unstored),
        };
        const toRecord = new Map<string, string>();
        const results: BatchInboundResult[] = [];
        for (const { entityId, payload } of items) {
            const version = typeof payload.version === 'string' ? payload.version : '';
            const state = states.get(entityId);
            const guarded = payload.isDeleted !== true && version !== '';
            if (
                guarded &&
                state?.storedVersion != null &&
                isNewerVersion(state.storedVersion, version)
            ) {
                results.push(inboundNoop(`order-state ${entityId}: version not newer than stored`));
                continue;
            }
            results.push(await this.applyEvent(ctx, entityId, payload, reads));
            if (
                guarded &&
                state &&
                (state.storedVersion === null || isNewerVersion(version, state.storedVersion))
            ) {
                state.storedVersion = version;
                toRecord.set(entityId, version);
            }
        }
        await this.orderVersions.recordBatch(ctx, 'order-state', toRecord);
        return results;
    }

    async apply(
        ctx: RequestContext,
        entityId: string,
        payload: Record<string, unknown>,
    ): Promise<InboundOutcome> {
        const version = typeof payload.version === 'string' ? payload.version : '';
        if (payload.isDeleted === true || version === '')
            return this.applyEvent(ctx, entityId, payload);
        const guarded = await this.orderVersions.apply(
            ctx,
            entityId,
            'order-state',
            version,
            txCtx => this.applyEvent(txCtx, entityId, payload),
        );
        return guarded.stale
            ? inboundNoop(`order-state ${entityId}: version not newer than stored`)
            : guarded.value;
    }

    private async applyEvent(
        ctx: RequestContext,
        entityId: string,
        payload: Record<string, unknown>,
        reads?: BatchReads,
    ): Promise<InboundOutcome> {
        if (payload.isDeleted === true) {
            return inboundNoop(`order-state ${entityId}: deleted, skipping`);
        }
        const dictionary = reads?.dictionary ?? (await this.statusReference.dictionary(ctx));
        const derivedStatus = this.resolveStatusCode(entityId, payload.statusCode, dictionary);
        const derivedStatusAt =
            parseTimestamp(payload.updatedAt) ?? parseTimestamp(payload.occurredAt);
        const stored = reads
            ? (reads.states.get(entityId) ?? null)
            : await this.externalOrderService.findByErpOrderId(ctx, entityId);
        if (!stored) {
            const skipped = reads
                ? reads.skipped.has(entityId)
                : (await this.skippedOrders.skippedAsExpired(ctx, [entityId])).has(entityId);
            if (skipped) {
                return inboundNoop(
                    `order-state ${entityId}: order was deliberately not created (${RETENTION_SKIP_REASON})`,
                );
            }
            throw new UnknownOrderUuidError(`order-state ${entityId}: order not stored here yet`);
        }

        if (stored.isExternal) {
            await this.externalOrderService.applyDerived(
                ctx,
                entityId,
                {
                    erpStatus: derivedStatus,
                    isPosted: typeof payload.isPosted === 'boolean' ? payload.isPosted : null,
                    erpStatusAt: derivedStatusAt,
                    paidAmountMinor: paidAmountMinor(payload),
                    erpFacts: orderStateFacts(payload),
                },
                reads?.dictionary,
            );
            return inboundApplied();
        }

        const resolved = await this.lineResolver.resolve(
            ctx,
            'order-state',
            entityId,
            payload.lines,
            false,
        );
        const terminal =
            resolved.lines.some(line => line.raw.cancelledQuantity !== undefined) ||
            (derivedStatus !== null &&
                (dictionary.has(derivedStatus, 'cancelled') ||
                    dictionary.has(derivedStatus, 'delivered')));
        // A terminal order holds no reserve: a line without a computed reserve reads as released (0).
        const computed = terminal
            ? resolved.lines
            : resolved.lines.filter(line => line.raw.reservedQuantity !== undefined);
        await this.reservationOrderState.handleOrderState(ctx, {
            orderEntityId: entityId,
            reservedLines: computed.map(line => ({
                productVariantId: line.productVariantId,
                reservedQuantity: Math.round(
                    Number(line.raw.reservedQuantity ?? 0) * line.ratioToBase,
                ),
            })),
            // A line without a computed reserve must not make the stored set look complete.
            linesDiscarded:
                resolved.withoutProductId > 0 || computed.length < resolved.lines.length,
            derivedStatus,
            derivedStatusAt,
            cancelFacts: {
                posted: typeof payload.isPosted === 'boolean' ? payload.isPosted : null,
                cancelledLines: resolved.lines.filter(
                    line => Number(line.raw.cancelledQuantity ?? 0) > 0,
                ).length,
                totalLines: resolved.lines.length,
            },
            paidAmountMinor: paidAmountMinor(payload),
            erpFacts: orderStateFacts(payload),
        });
        return resolved.withoutProductId > 0
            ? inboundNoop(
                  `order-state ${entityId}: applied without ${resolved.withoutProductId} line(s) lacking a productId`,
              )
            : inboundApplied();
    }

    // Absent means nothing derived; a code missing from the dictionary retries (bounded by the inbox policy).
    private resolveStatusCode(
        entityId: string,
        statusCode: unknown,
        dictionary: OrderStatusDictionary,
    ): string | null {
        if (typeof statusCode !== 'string' || statusCode === '') return null;
        if (!dictionary.get(statusCode)) {
            throw new MissingDependencyError(
                `order-state ${entityId}: status ${statusCode} is not in the order status dictionary yet`,
            );
        }
        return statusCode;
    }
}
