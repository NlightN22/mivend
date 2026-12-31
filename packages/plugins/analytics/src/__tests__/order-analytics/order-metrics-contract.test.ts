import * as protobuf from 'protobufjs';
import { describe, expect, it } from 'vitest';

import { ORDER_METRICS_PROTO, TIMESTAMP_PROTO } from '../../order-analytics/order-metrics.proto';
import { ORDER_SLICES_PROTO } from '../../order-slices/order-slices.proto';
import { SALES_DYNAMICS_PROTO } from '../../sales-analytics/sales-dynamics.proto';
import { SALES_METRICS_PROTO } from '../../sales-analytics/sales-metrics.proto';

function fieldIds(proto: string, message: string): Record<string, number> {
    const root = new protobuf.Root();
    protobuf.parse(TIMESTAMP_PROTO, root);
    protobuf.parse(ORDER_METRICS_PROTO, root);
    protobuf.parse(ORDER_SLICES_PROTO, root);
    protobuf.parse(SALES_METRICS_PROTO, root);
    protobuf.parse(SALES_DYNAMICS_PROTO, root);
    const type = root.lookupType(`analytics.v1.${message}`);
    return Object.fromEntries(Object.values(type.fields).map(f => [f.name, f.id]));
}

describe('analytics contract v0.10.1 consumer copy', () => {
    it('carries the order exclude, manufacturer group, category and customer group fields', () => {
        expect(fieldIds(ORDER_METRICS_PROTO, 'GetOrderTurnoverRequest')).toMatchObject({
            excludeCustomerIds: 14,
            excludeOrganizationIds: 15,
            excludePointOfSaleIds: 16,
            excludeManagerIds: 17,
            excludeCounterpartyManagerIds: 18,
            excludeProductIds: 19,
            excludeManufacturerIds: 20,
            manufacturerGroupIds: 21,
            excludeManufacturerGroupIds: 22,
            productCategoryIds: 23,
            excludeProductCategoryIds: 24,
            customerGroupIds: 25,
            excludeCustomerGroupIds: 26,
        });
    });

    it('carries the shipment scheme and order status fields and the filter values rpc', () => {
        expect(fieldIds(ORDER_METRICS_PROTO, 'GetOrderTurnoverRequest')).toMatchObject({
            shipmentSchemes: 27,
            excludeShipmentSchemes: 28,
            orderStatuses: 29,
            excludeOrderStatuses: 30,
        });
        expect(fieldIds(ORDER_METRICS_PROTO, 'ListOrderTurnoverFilterValuesRequest')).toEqual({
            kind: 1,
            from: 2,
            to: 3,
            organizationIds: 4,
        });
        expect(fieldIds(ORDER_METRICS_PROTO, 'OrderFilterValue')).toEqual({
            value: 1,
            orderCount: 2,
        });
        expect(fieldIds(ORDER_METRICS_PROTO, 'ListOrderTurnoverFilterValuesResponse')).toEqual({
            values: 1,
        });
    });

    it('carries the sales exclude and counterparty group fields', () => {
        expect(fieldIds(SALES_METRICS_PROTO, 'GetSalesTurnoverRequest')).toMatchObject({
            excludeCounterpartyIds: 11,
            excludeOrganizationIds: 12,
            excludeContractIds: 13,
            excludeCounterpartyManagerIds: 14,
            counterpartyGroupIds: 15,
            excludeCounterpartyGroupIds: 16,
        });
    });
});

describe('analytics contract v0.35.0 sales copy', () => {
    it('carries the sets, brand and product filters and the dynamics messages', () => {
        expect(fieldIds(SALES_METRICS_PROTO, 'GetSalesTurnoverRequest')).toMatchObject({
            productIds: 17,
            excludeProductIds: 18,
            propertyFilters: 19,
            counterpartySets: 20,
            manufacturerIds: 21,
            excludeManufacturerIds: 22,
        });
        expect(fieldIds(SALES_METRICS_PROTO, 'CounterpartySet')).toEqual({
            setId: 1,
            counterpartyIds: 2,
        });
        expect(fieldIds(SALES_DYNAMICS_PROTO, 'SalesDynamicsRow')).toMatchObject({
            amount: 4,
            documentCount: 5,
            previous: 6,
            yearAgo: 7,
        });
        expect(fieldIds(SALES_DYNAMICS_PROTO, 'SalesChange')).toEqual({
            amount: 1,
            delta: 2,
            percent: 3,
        });
    });
});
