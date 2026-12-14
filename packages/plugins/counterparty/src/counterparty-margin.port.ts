import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';

import type { CounterpartyTurnoverRequest } from './counterparty-turnover.port';

export type CounterpartyMarginRequest = CounterpartyTurnoverRequest & { customerErpIds: string[] };

// Gross profit of the sale lines with a known cost, and how many lines that is.
export interface CounterpartyMarginFigure {
    revenue: string;
    profit: string;
    linesTotal: number;
    linesWithCost: number;
    linesEstimated: number;
}

export interface CounterpartyMarginSource {
    // Null means no trustworthy figure, never zero.
    margin(
        ctx: RequestContext,
        request: CounterpartyMarginRequest,
    ): Promise<CounterpartyMarginFigure | null>;
}

// The analytics plugin registers the source; this plugin never imports it.
@Injectable()
export class CounterpartyMarginPort implements CounterpartyMarginSource {
    private source: CounterpartyMarginSource | null = null;

    register(source: CounterpartyMarginSource): void {
        this.source = source;
    }

    async margin(
        ctx: RequestContext,
        request: CounterpartyMarginRequest,
    ): Promise<CounterpartyMarginFigure | null> {
        return this.source ? this.source.margin(ctx, request) : null;
    }
}
