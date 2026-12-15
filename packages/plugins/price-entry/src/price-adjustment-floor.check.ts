import { Injectable, OnModuleInit } from '@nestjs/common';
import { CheckRegistry, MANAGER_STAGES, MANAGER_SUBJECT_TYPE } from '@mivend/plugin-checks';
import type { CheckContext, Finding, ManagerActionSubject } from '@mivend/plugin-checks';

import { FloorPriceService } from './floor-price.service';

export const PRICE_FLOOR_CHECK_CODE = 'manager.price-adjustment-floor';

export type PriceDirection = 'increases-discount' | 'reduces-discount' | 'unchanged';

export interface PriceAdjustmentParams {
    variantId: string;
    counterpartyId?: number | null;
    requestedPrice: number;
    // The line's price without any discount (null when unknown) and which way the request moves the discount.
    referencePrice: number | null;
    direction: PriceDirection;
}

// Runs regardless of the viewer's rights; the only consumer besides the floorPrice query.
// Facts never carry the threshold: the manager must not learn it from a finding, error or row.
@Injectable()
export class PriceAdjustmentFloorCheck implements OnModuleInit {
    constructor(
        private registry: CheckRegistry,
        private floorPriceService: FloorPriceService,
    ) {}

    onModuleInit(): void {
        this.registry.registerCheck<ManagerActionSubject<PriceAdjustmentParams>>({
            code: PRICE_FLOOR_CHECK_CODE,
            subjectType: MANAGER_SUBJECT_TYPE,
            stages: [MANAGER_STAGES.adjustPrice],
            description: 'Manual price is below the floor price, or no floor price is known',
            defaultConsequence: 'require-approval',
            evaluate: (subject, context) => this.evaluate(subject, context),
        });
    }

    async evaluate(
        subject: ManagerActionSubject<PriceAdjustmentParams>,
        { ctx }: CheckContext,
    ): Promise<Finding[]> {
        const { variantId, requestedPrice, counterpartyId } = subject.params;
        const floorPrice =
            (
                await this.floorPriceService.forVariants(
                    ctx,
                    [variantId],
                    counterpartyId ? [counterpartyId] : [],
                )
            ).get(variantId) ?? null;
        // No floor yet (ERP hasn't pushed one): flagged, never unlimited discounting.
        if (floorPrice !== null && requestedPrice >= floorPrice) return [];
        return [
            {
                severity: 'warning',
                facts: { variantId, reason: floorPrice === null ? 'no-floor' : 'below-floor' },
                messageKey: 'manager.price-adjustment-floor.below-floor',
            },
        ];
    }
}
