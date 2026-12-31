import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import {
    ContractConsumptionPort,
    ContractConsumptionUnavailableError,
    type ConsumptionFigure,
    type ConsumptionRequest,
    type ConsumptionSource,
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

function sliceOf(request: ConsumptionRequest): TurnoverSlice {
    const condition: Partial<SliceCondition> = {
        ...(request.manufacturerId ? { manufacturerIds: [request.manufacturerId] } : {}),
        ...(request.productCategoryId ? { productCategoryIds: [request.productCategoryId] } : {}),
    };
    return {
        sliceId: request.key,
        customerIds: [request.counterpartyErpId],
        condition,
        validFrom: day(request.from),
        validTo: dayAfter(request.to),
    };
}

// Shipped sales net of returns per contract (basis SALES, split CONTRACT), server to server; a failure is an explicit error, never zero.
@Injectable()
export class ContractConsumptionAdapter implements ConsumptionSource, OnApplicationBootstrap {
    constructor(
        private readonly client: OrderSlicesClient,
        private readonly currencies: SalesCurrencyResolverService,
        private readonly weights: WeightFactReader,
        private readonly port: ContractConsumptionPort,
    ) {}

    onApplicationBootstrap(): void {
        this.port.register(this);
    }

    async fetch(
        ctx: RequestContext,
        requests: readonly ConsumptionRequest[],
    ): Promise<Map<string, ConsumptionFigure[]>> {
        const weighed = requests.filter(r => r.measure === 'weight');
        const counted = requests.filter(r => r.measure !== 'weight');
        const calls = [true, false].flatMap(scoped =>
            chunkIds(
                counted.filter(r => (r.contractErpId !== null) === scoped).map(r => r.key),
                MAX_SALES_SLICES_PER_CALL,
            ),
        );
        if (calls.length > MAX_SALES_CALLS_PER_READ) {
            throw new QueryTooLargeError(MAX_SALES_CALLS_PER_READ * MAX_SALES_SLICES_PER_CALL);
        }
        const byKey = new Map(requests.map(r => [r.key, r]));
        const result = new Map<string, ConsumptionFigure[]>(requests.map(r => [r.key, []]));
        if (weighed.length) {
            const subjects = weighed.map(r => ({
                ...r,
                contractErpId: r.contractErpId ?? undefined,
                counterpartyErpIds: [r.counterpartyErpId],
                organizationIds: [r.organizationId],
            }));
            for (const [key, figures] of await this.weights.read(ctx, subjects))
                result.set(key, figures);
        }
        for (const keys of calls) {
            const part = keys.map(key => byKey.get(key) as ConsumptionRequest);
            const rows = await this.call(part);
            const toCode = await this.currencies.resolver(
                ctx,
                rows.map(r => r.currency),
            );
            for (const row of rows) {
                const request = byKey.get(row.sliceId);
                if (!request || (request.contractErpId && row.contractId !== request.contractErpId))
                    continue;
                result.get(request.key)?.push({
                    currency: toCode(row.currency),
                    quantity: row.productQuantity,
                    amount: row.productAmount,
                });
            }
        }
        return result;
    }

    private async call(
        part: ConsumptionRequest[],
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
                organizationIds: [...new Set(part.map(r => r.organizationId))],
                contractIds: [
                    ...new Set(part.flatMap(r => (r.contractErpId ? [r.contractErpId] : []))),
                ],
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
