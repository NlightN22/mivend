import { toTimestamp } from '../order-analytics/order-metrics-grpc';
import type { ActiveUnitCountRequest } from './customer-base.types';

// Net sales without VAT; the currency stays the management one.
export function activeUnitCountWire(request: ActiveUnitCountRequest): object {
    const { filters } = request;
    return {
        criteria: {
            from: toTimestamp(request.from),
            to: toTimestamp(request.to),
            timeZone: request.timeZone,
            unit: `ACTIVITY_UNIT_${request.unit ?? 'COUNTERPARTY'}`,
            singleUnitCounterpartyIds: request.singleUnitCounterpartyIds ?? [],
            threshold: request.threshold,
            basis: 'AMOUNT_BASIS_WITHOUT_VAT',
            mainManagerOnly: request.split?.mainManagerOnly ?? false,
            counterpartyGroupIds: filters.counterpartyGroupIds,
            organizationIds: filters.organizationIds,
            manufacturerIds: filters.manufacturerIds,
            manufacturerGroupIds: filters.manufacturerGroupIds,
            productCategoryIds: filters.productCategoryIds,
            productIds: filters.productIds,
            propertyFilters: filters.propertyFilters,
            excludeManufacturerIds: filters.excludeManufacturerIds,
            excludeManufacturerGroupIds: filters.excludeManufacturerGroupIds,
            excludeProductCategoryIds: filters.excludeProductCategoryIds,
            excludeProductIds: filters.excludeProductIds,
        },
        granularity: 'GRANULARITY_MONTH',
        splitDimension: request.split
            ? `ACTIVITY_SPLIT_${request.split.by}`
            : 'ACTIVITY_SPLIT_NONE',
        unitSets: request.sets.map(set => ({ setId: set.setId, unitIds: set.unitIds })),
    };
}
