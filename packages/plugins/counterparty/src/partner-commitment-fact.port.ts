import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import {
    ContractConsumptionUnavailableError,
    type ConsumptionFigure,
} from './contract-consumption.port';

export interface PartnerFactRequest {
    // Echoed in the answer; unique within one call.
    key: string;
    counterpartyErpIds: string[];
    organizationIds: string[];
    // Calendar days, both inclusive.
    from: string;
    to: string;
    manufacturerId: string | null;
    productCategoryId: string | null;
    measure?: 'weight';
}

export interface PartnerFactSource {
    fetch(
        ctx: RequestContext,
        requests: readonly PartnerFactRequest[],
    ): Promise<Map<string, ConsumptionFigure[]>>;
}

// The analytics plugin registers the source; without one the fact is unavailable, never zero.
@Injectable()
export class PartnerCommitmentFactPort implements PartnerFactSource {
    private source: PartnerFactSource | null = null;

    register(source: PartnerFactSource): void {
        this.source = source;
    }

    fetch(
        ctx: RequestContext,
        requests: readonly PartnerFactRequest[],
    ): Promise<Map<string, ConsumptionFigure[]>> {
        if (!this.source) {
            throw new ContractConsumptionUnavailableError('the analytics service is not connected');
        }
        return this.source.fetch(ctx, requests);
    }
}
