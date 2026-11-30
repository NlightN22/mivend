import { Injectable, Logger } from '@nestjs/common';
import { RequestContext } from '@vendure/core';
import { CustomerPricingService } from '@mivend/plugin-customer-pricing';
import { PriceEntryService } from '@mivend/plugin-price-entry';

import { MissingReferenceError } from '../types';
import { inboundApplied, inboundNoop } from './inbound-stream-handler';
import type {
    BatchInboundItem,
    BatchInboundResult,
    BatchInboundStreamHandler,
    InboundOutcome,
} from './inbound-stream-handler';

interface PriceChange {
    productId: string;
    priceTypeId: string;
    removal: boolean;
    value: number;
}

const loggerCtx = 'IntegrationPriceHandler';

// priceTypeId is the ERP's GUID, not a local id: resolve it via PriceType.externalId.
// Mapping lives in PriceTypeStreamHandler.
@Injectable()
export class PriceStreamHandler implements BatchInboundStreamHandler {
    constructor(
        private readonly customerPricingService: CustomerPricingService,
        private readonly priceEntryService: PriceEntryService,
    ) {}

    async apply(
        ctx: RequestContext,
        entityId: string,
        payload: Record<string, unknown>,
    ): Promise<InboundOutcome> {
        const change = this.decode(entityId, payload);
        if ('kind' in change) return change;
        const priceType = await this.customerPricingService.findPriceTypeByExternalId(
            ctx,
            change.priceTypeId,
        );
        return this.applyChange(ctx, entityId, change, priceType?.code ?? null);
    }

    // Upserts of a chunk are written in one statement; a removal flushes the ones before it to keep their order.
    async applyBatch(
        ctx: RequestContext,
        items: BatchInboundItem[],
    ): Promise<BatchInboundResult[]> {
        const codes = new Map<string, string | null>();
        const results: BatchInboundResult[] = [];
        let pending: Array<{ productExternalId: string; priceTypeCode: string; price: number }> =
            [];
        const flush = async (): Promise<void> => {
            await this.priceEntryService.upsertManyByProduct(ctx, pending);
            pending = [];
        };
        for (const { entityId, payload } of items) {
            const change = this.decode(entityId, payload);
            if ('kind' in change) {
                results.push(change);
                continue;
            }
            if (!codes.has(change.priceTypeId)) {
                const found = await this.customerPricingService.findPriceTypeByExternalId(
                    ctx,
                    change.priceTypeId,
                );
                codes.set(change.priceTypeId, found?.code ?? null);
            }
            const code = codes.get(change.priceTypeId) ?? null;
            if (!change.removal && code !== null) {
                pending.push({
                    productExternalId: change.productId,
                    priceTypeCode: code,
                    price: Math.round(change.value * 100),
                });
                results.push(inboundApplied());
                continue;
            }
            await flush();
            results.push(await this.applyChange(ctx, entityId, change, code));
        }
        await flush();
        return results;
    }

    private decode(
        entityId: string,
        payload: Record<string, unknown>,
    ): PriceChange | InboundOutcome {
        const removal = payload.isActive !== true || payload.isDeleted === true;
        // A tombstone carries identity only in entityId ("productId:priceTypeId"); its body fields are empty.
        const [keyProductId = '', keyPriceTypeId = ''] = entityId.split(':');
        const productId = String(payload.productId || (removal ? keyProductId : ''));
        const priceTypeId = String(payload.priceTypeId || (removal ? keyPriceTypeId : ''));
        const value = Number.parseFloat(String(payload.value ?? ''));

        // Absent isActive means false (proto3 zero-value omission, see types.ts), so it removes too.
        if (!productId || !priceTypeId || (!removal && Number.isNaN(value))) {
            return inboundNoop(`price ${entityId}: missing productId/priceTypeId/value, skipping`);
        }
        return { productId, priceTypeId, removal, value };
    }

    private async applyChange(
        ctx: RequestContext,
        entityId: string,
        { productId, priceTypeId, removal, value }: PriceChange,
        priceTypeCode: string | null,
    ): Promise<InboundOutcome> {
        // Out-of-order stream delivery: the price-type event for this GUID may not have been
        // processed yet. Not a bug — skip and let a later retry/version pick it up.
        if (priceTypeCode === null) {
            if (removal) return inboundNoop(`price ${entityId}: tombstone for unknown price type`);
            // Issue #96: ordinary eventual-consistency race (price-type stream not consumed yet),
            // not a malformed payload — retry via MissingReferenceError instead of dropping.
            throw new MissingReferenceError(
                `price ${entityId}: no PriceType found for priceTypeId=${priceTypeId}`,
            );
        }

        if (removal) {
            const removed = await this.priceEntryService.removeByProduct(
                ctx,
                productId,
                priceTypeCode,
            );
            return removed
                ? inboundApplied()
                : inboundNoop(`price ${entityId}: tombstone, no stored price`);
        }

        const priceInCents = Math.round(value * 100);
        await this.priceEntryService.upsertByProduct(ctx, productId, priceTypeCode, priceInCents);
        Logger.verbose(
            `Upserted price productId=${productId} priceType=${priceTypeCode} value=${value}`,
            loggerCtx,
        );
        return inboundApplied();
    }
}
