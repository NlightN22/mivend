import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import {
    ContractConsumptionUnavailableError,
    PartnerCommitmentFactPort,
    type ConsumptionFigure,
    type PartnerFactRequest,
    type PartnerFactSource,
} from '@mivend/plugin-counterparty';
import { QueryTooLargeError } from 'shared';

import { OrderMetricsError } from '../order-analytics/order-metrics.types';
import { SalesCurrencyResolverService } from '../sales-analytics/sales-currency-resolver.service';
import { WeightFactReader } from '../sales-lines/weight-fact.reader';
import { OrderSlicesClient } from './order-slices.client';
import { chunkIds } from './organization-split.service';
import { MAX_SALES_CALLS_PER_READ, MAX_SALES_SLICES_PER_CALL } from './order-slices.types';
import type { SliceCondition, TurnoverSlice } from './order-slices.types';

const day = (value: string): Date => new Date(`${value}T00:00:00Z`);
const dayAfter = (value: string): Date => new Date(day(value).getTime() + 86_400_000);

function sliceOf(request: PartnerFactRequest): TurnoverSlice {
    const condition: Partial<SliceCondition> = {
        ...(request.manufacturerId ? { manufacturerIds: [request.manufacturerId] } : {}),
        ...(request.productCategoryId ? { productCategoryIds: [request.productCategoryId] } : {}),
    };
    return {
        sliceId: request.key,
        customerIds: request.counterpartyErpIds,
        condition,
        validFrom: day(request.from),
        validTo: dayAfter(request.to),
    };
}

// Shipped sales net of returns for the counterparties of a partner commitment; a failure is an explicit error, never zero.
@Injectable()
export class PartnerCommitmentFactAdapter implements PartnerFactSource, OnApplicationBootstrap {
    constructor(
        private readonly client: OrderSlicesClient,
        private readonly currencies: SalesCurrencyResolverService,
        private readonly weights: WeightFactReader,
        private readonly port: PartnerCommitmentFactPort,
    ) {}

    onApplicationBootstrap(): void {
        this.port.register(this);
    }

    async fetch(
        ctx: RequestContext,
        requests: readonly PartnerFactRequest[],
    ): Promise<Map<string, ConsumptionFigure[]>> {
        const weighed = requests.filter(r => r.measure === 'weight');
        const counted = requests.filter(r => r.measure !== 'weight');
        const calls = chunkIds(
            counted.map(r => r.key),
            MAX_SALES_SLICES_PER_CALL,
        );
        if (calls.length > MAX_SALES_CALLS_PER_READ) {
            throw new QueryTooLargeError(MAX_SALES_CALLS_PER_READ * MAX_SALES_SLICES_PER_CALL);
        }
        const byKey = new Map(requests.map(r => [r.key, r]));
        const result = new Map<string, ConsumptionFigure[]>(requests.map(r => [r.key, []]));
        if (weighed.length) {
            for (const [key, figures] of await this.weights.read(ctx, weighed))
                result.set(key, figures);
        }
        for (const keys of calls) {
            const rows = await this.call(keys.map(key => byKey.get(key) as PartnerFactRequest));
            const toCode = await this.currencies.resolver(
                ctx,
                rows.map(r => r.currency),
            );
            for (const row of rows) {
                result.get(row.sliceId)?.push({
                    currency: toCode(row.currency),
                    quantity: row.productQuantity,
                    amount: row.productAmount,
                });
            }
        }
        return result;
    }

    private async call(
        part: PartnerFactRequest[],
    ): ReturnType<OrderSlicesClient['getOrderTurnoverBySlices']> {
        try {
            return await this.client.getOrderTurnoverBySlices({
                basis: 'SALES',
                from: day(part.map(r => r.from).sort()[0]),
                to: dayAfter(
                    part
                        .map(r => r.to)
                        .sort()
                        .reverse()[0],
                ),
                granularity: 'NONE',
                timeZone: '',
                organizationIds: [...new Set(part.flatMap(r => r.organizationIds))],
                slices: part.map(sliceOf),
            });
        } catch (error) {
            if (error instanceof OrderMetricsError) {
                throw new ContractConsumptionUnavailableError(`${error.kind}: ${error.message}`);
            }
            throw error;
        }
    }
}
