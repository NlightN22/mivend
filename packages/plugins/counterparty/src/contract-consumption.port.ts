import { Injectable } from '@nestjs/common';
import { InternalServerError } from '@vendure/core';
import type { RequestContext } from '@vendure/core';

import type { LeftOut } from './commitment-consumed';

export interface ConsumptionRequest {
    // Echoed in the answer; unique within one call.
    key: string;
    counterpartyErpId: string;
    // Null: all contracts of the counterparty.
    contractErpId: string | null;
    organizationId: string;
    // Calendar days, both inclusive.
    from: string;
    to: string;
    manufacturerId: string | null;
    productCategoryId: string | null;
    // Set for a weight commitment: kilograms come from the sales lines.
    measure?: 'weight';
}

// Shipped sales net of returns, without VAT and services, one entry per currency.
export interface ConsumptionFigure {
    currency: string;
    quantity: string;
    amount: string;
    weightKg?: string;
    leftOut?: LeftOut;
}

export interface ConsumptionSource {
    fetch(
        ctx: RequestContext,
        requests: readonly ConsumptionRequest[],
    ): Promise<Map<string, ConsumptionFigure[]>>;
    // When the figures were last refreshed; a source that does not know it omits the method.
    snapshotAt?(ctx: RequestContext): Promise<Date | null>;
}

export class ContractConsumptionUnavailableError extends InternalServerError {
    constructor(
        reason: string,
        readonly tooLarge = false,
    ) {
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

    async snapshotAt(ctx: RequestContext): Promise<Date | null> {
        return (await this.source?.snapshotAt?.(ctx)) ?? null;
    }
}
