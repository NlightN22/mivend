import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import {
    CounterpartyTurnoverPort,
    type CounterpartyTurnoverFigure,
    type CounterpartyTurnoverRequest,
    type CounterpartyTurnoverSource,
} from '@mivend/plugin-counterparty';

import { sumDecimals } from '../order-analytics/order-turnover-merge';
import { OrderSliceAnalyticsService } from './order-slice-analytics.service';
import type { SliceCondition } from './order-slices.types';

// The service takes parts of at most 12 months; longer than five parts is refused.
const MAX_PARTS = 5;

function yearParts(from: Date, to: Date): Array<{ from: Date; to: Date }> | null {
    const parts: Array<{ from: Date; to: Date }> = [];
    let start = from;
    while (start < to) {
        if (parts.length === MAX_PARTS) return null;
        const next = new Date(start);
        next.setUTCFullYear(next.getUTCFullYear() + 1);
        const end = next < to ? next : to;
        parts.push({ from: start, to: end });
        start = end;
    }
    return parts;
}

// Sales turnover of named customers, server to server; anything short of a complete answer is null.
@Injectable()
export class CounterpartyTurnoverAdapter
    implements CounterpartyTurnoverSource, OnApplicationBootstrap
{
    constructor(
        private readonly slices: OrderSliceAnalyticsService,
        private readonly port: CounterpartyTurnoverPort,
    ) {}

    onApplicationBootstrap(): void {
        this.port.register(this);
    }

    async turnover(
        ctx: RequestContext,
        request: CounterpartyTurnoverRequest,
    ): Promise<CounterpartyTurnoverFigure[] | null> {
        const parts = yearParts(request.from, request.to);
        if (!parts) return null;
        const scope = await this.slices.visibleScope(ctx);
        // A customer the report scope would cut would leave a partial figure.
        if (scope.visible && request.customerErpIds.some(id => !scope.visible?.has(id))) {
            return null;
        }
        const condition: Partial<SliceCondition> = {
            ...(request.manufacturerId ? { manufacturerIds: [request.manufacturerId] } : {}),
            ...(request.productCategoryId
                ? { productCategoryIds: [request.productCategoryId] }
                : {}),
        };
        const totals = new Map<string, string[]>();
        for (const part of parts) {
            const result = await this.slices.query(ctx, {
                basis: 'SALES',
                from: part.from,
                to: part.to,
                scope,
                slices: [
                    {
                        sliceId: 'previous',
                        customerIds: request.customerErpIds,
                        condition,
                        validFrom: part.from,
                        validTo: part.to,
                    },
                ],
            });
            if (result.state !== 'OK') return null;
            for (const row of result.rows) {
                totals.set(row.currency, [...(totals.get(row.currency) ?? []), row.productAmount]);
            }
        }
        return [...totals]
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([currency, amounts]) => ({
                currency,
                amount: amounts.reduce((a, b) => sumDecimals(a, b, 2)),
            }));
    }
}
