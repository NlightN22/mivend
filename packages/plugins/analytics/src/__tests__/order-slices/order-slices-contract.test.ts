import * as protobuf from 'protobufjs';
import { describe, expect, it } from 'vitest';

import { ORDER_METRICS_PROTO, TIMESTAMP_PROTO } from '../../order-analytics/order-metrics.proto';
import { ORDER_SLICES_PROTO } from '../../order-slices/order-slices.proto';

const fieldIds = (message: string): Record<string, number> => {
    const root = new protobuf.Root();
    protobuf.parse(TIMESTAMP_PROTO, root);
    protobuf.parse(ORDER_METRICS_PROTO, root);
    protobuf.parse(ORDER_SLICES_PROTO, root);
    const type = root.lookupType(`analytics.v1.${message}`);
    return Object.fromEntries(Object.values(type.fields).map(f => [f.name, f.id]));
};

describe('analytics contract v0.21.0 consumer copy of order_slices', () => {
    it('carries the slice request and row fields', () => {
        expect(fieldIds('GetOrderTurnoverBySlicesRequest')).toEqual({
            from: 1,
            to: 2,
            granularity: 3,
            timeZone: 4,
            organizationIds: 5,
            slices: 6,
            basis: 7,
            contractIds: 8,
            split: 9,
        });
        expect(fieldIds('TurnoverSlice')).toEqual({
            sliceId: 1,
            customerIds: 2,
            customerGroupIds: 3,
            condition: 4,
            negateCondition: 5,
            validFrom: 6,
            validTo: 7,
            includeConditions: 8,
            excludeConditions: 9,
            counterpartyManagerIds: 10,
            counterpartyAnyManagerIds: 11,
        });
        expect(fieldIds('ProductCondition')).toEqual({
            productIds: 1,
            manufacturerIds: 2,
            manufacturerGroupIds: 3,
            productCategoryIds: 4,
            propertyFilters: 5,
        });
        expect(fieldIds('PropertyFilter')).toEqual({
            propertyId: 1,
            valueIds: 2,
            contains: 3,
            min: 4,
            max: 5,
            boolValue: 6,
            andWithSameProperty: 7,
        });
        expect(fieldIds('SliceTurnoverRow')).toEqual({
            sliceId: 1,
            periodStart: 2,
            currency: 3,
            orderCount: 4,
            productQuantity: 5,
            productAmount: 6,
            linesWithoutAmount: 7,
            contractId: 8,
        });
    });
});
