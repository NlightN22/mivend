import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';

export interface CounterpartyTurnoverRequest {
    // Null means every customer, answered only to a viewer who sees them all.
    customerErpIds: string[] | null;
    from: Date;
    // Exclusive.
    to: Date;
    manufacturerId: string | null;
    productCategoryId: string | null;
}

// Shipped sales net of returns, without VAT and services; one entry per currency.
export interface CounterpartyTurnoverFigure {
    currency: string;
    amount: string;
}

export interface CounterpartyTurnoverSource {
    // Null means no trustworthy figure, never zero.
    turnover(
        ctx: RequestContext,
        request: CounterpartyTurnoverRequest,
    ): Promise<CounterpartyTurnoverFigure[] | null>;
}

// The analytics plugin registers the source; this plugin never imports it.
@Injectable()
export class CounterpartyTurnoverPort implements CounterpartyTurnoverSource {
    private source: CounterpartyTurnoverSource | null = null;

    register(source: CounterpartyTurnoverSource): void {
        this.source = source;
    }

    async turnover(
        ctx: RequestContext,
        request: CounterpartyTurnoverRequest,
    ): Promise<CounterpartyTurnoverFigure[] | null> {
        return this.source ? this.source.turnover(ctx, request) : null;
    }
}
