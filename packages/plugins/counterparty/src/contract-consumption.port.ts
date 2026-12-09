import { Injectable } from '@nestjs/common';
import { InternalServerError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';

export interface ConsumptionRequest {
    // Echoed in the answer; unique within one call.
    key: string;
    counterpartyErpId: string;
    contractErpId: string;
    organizationId: string;
    // Calendar days, both inclusive.
    from: string;
    to: string;
    manufacturerId: string | null;
    productCategoryId: string | null;
}

// Shipped sales net of returns, without VAT and services, one entry per currency.
export interface ConsumptionFigure {
    currency: string;
    quantity: string;
    amount: string;
}

export interface ConsumptionSource {
    fetch(
        ctx: RequestContext,
        requests: readonly ConsumptionRequest[],
    ): Promise<Map<string, ConsumptionFigure[]>>;
}

export class ContractConsumptionUnavailableError extends InternalServerError {
    constructor(reason: string) {
        super(`Contract consumption is unavailable: ${reason}`);
    }
}

// The analytics plugin registers the source; this plugin never imports it.
@Injectable()
export class ContractConsumptionPort implements ConsumptionSource {
    private source: ConsumptionSource | null = null;

    register(source: ConsumptionSource): void {
        this.source = source;
    }

    fetch(
        ctx: RequestContext,
        requests: readonly ConsumptionRequest[],
    ): Promise<Map<string, ConsumptionFigure[]>> {
        if (!this.source) {
            throw new ContractConsumptionUnavailableError('the analytics service is not connected');
        }
        return this.source.fetch(ctx, requests);
    }
}
