import * as protobuf from 'protobufjs';
import { describe, expect, it } from 'vitest';

import { ORDER_METRICS_PROTO, TIMESTAMP_PROTO } from '../../order-analytics/order-metrics.proto';
import { ORDER_SLICES_PROTO } from '../../order-slices/order-slices.proto';
import { CUSTOMER_BASE_PROTO } from '../../customer-base/customer-base.proto';

const root = new protobuf.Root();
protobuf.parse(TIMESTAMP_PROTO, root);
protobuf.parse(ORDER_METRICS_PROTO, root);
protobuf.parse(ORDER_SLICES_PROTO, root);
protobuf.parse(CUSTOMER_BASE_PROTO, root);

const fieldIds = (message: string): Record<string, number> =>
    Object.fromEntries(
        Object.values(root.lookupType(`analytics.v1.${message}`).fields).map(f => [f.name, f.id]),
    );

describe('analytics contract v0.20.0 consumer copy of customer_base', () => {
    it('carries the list request, row and response fields', () => {
        expect(fieldIds('ListUnitActivityRequest')).toEqual({
            criteria: 1,
            historyDays: 2,
            sort: 3,
            pageSize: 4,
            pageToken: 5,
            onlyActive: 6,
            asOf: 7,
            states: 8,
            fadingGaps: 9,
            lostGaps: 10,
            lostDays: 11,
            newMaxShipments: 12,
            newWindowDays: 13,
            minGapDays: 14,
            cyclePolicy: 15,
        });
        expect(fieldIds('UnitActivityRow')).toEqual({
            unitId: 1,
            lastShipmentDate: 2,
            shipmentDays: 3,
            medianGapDays: 4,
            amount: 5,
            active: 6,
            firstShipmentDate: 7,
            state: 8,
            daysSinceLast: 9,
            gapsSinceLast: 10,
            cycleDays: 11,
            cycleBasis: 12,
            counterpartyId: 13,
            deliveryPointId: 14,
        });
        expect(fieldIds('ListUnitActivityResponse')).toEqual({
            rows: 1,
            nextPageToken: 2,
            linesOtherCurrency: 3,
            stateCounts: 4,
            groupCycleDays: 5,
        });
        expect(fieldIds('UnitStateCount')).toEqual({ state: 1, units: 2 });
    });

    it('names the sort and state values the client sends', () => {
        const sort = root.lookupEnum('analytics.v1.UnitSort').values;
        for (const name of ['LAST_SHIPMENT_ASC', 'LAST_SHIPMENT_DESC', 'GAPS_SINCE_LAST_DESC']) {
            expect(sort).toHaveProperty(`UNIT_SORT_${name}`);
        }
        const state = root.lookupEnum('analytics.v1.UnitState').values;
        expect(Object.keys(state)).toEqual([
            'UNIT_STATE_UNSPECIFIED',
            'UNIT_STATE_ACTIVE',
            'UNIT_STATE_FADING',
            'UNIT_STATE_LOST',
            'UNIT_STATE_NEW',
        ]);
    });

    it('carries the split fields of the active unit count', () => {
        expect(fieldIds('GetActiveUnitCountRequest')).toMatchObject({
            criteria: 1,
            granularity: 2,
            splitDimension: 3,
            unitSets: 4,
        });
        expect(fieldIds('ActiveUnitCountRow')).toMatchObject({
            periodStart: 1,
            dimensionId: 2,
            activeUnits: 3,
            setId: 6,
        });
        expect(fieldIds('ActivityCriteria')).toMatchObject({
            mainManagerOnly: 11,
            singleUnitCounterpartyIds: 31,
        });
        const split = root.lookupEnum('analytics.v1.ActivitySplit').values;
        for (const name of ['MANUFACTURER', 'PRODUCT_CATEGORY', 'COUNTERPARTY_MANAGER']) {
            expect(split).toHaveProperty(`ACTIVITY_SPLIT_${name}`);
        }
    });
});
