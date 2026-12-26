import * as protobuf from 'protobufjs';
import { describe, expect, it } from 'vitest';

import { TIMESTAMP_PROTO } from '../../order-analytics/order-metrics.proto';
import {
    medianCycleByCounterparty,
    type PaymentCycleRow,
} from '../../payment-cycle/payment-cycle.client';
import { PAYMENT_CYCLE_PROTO } from '../../payment-cycle/payment-cycle.proto';

const ids = (message: string): Record<string, number> => {
    const root = new protobuf.Root();
    protobuf.parse(TIMESTAMP_PROTO, root);
    protobuf.parse(PAYMENT_CYCLE_PROTO, root);
    return Object.fromEntries(
        Object.values(root.lookupType(`analytics.v1.${message}`).fields).map(f => [f.name, f.id]),
    );
};

const row = (over: Partial<PaymentCycleRow>): PaymentCycleRow => ({
    counterpartyId: 'c1',
    currency: 'RUB',
    documentsPaid: 10,
    meanDays: 4,
    p50Days: 3,
    p90Days: 9,
    documentsUnpaid: 0,
    insufficientData: false,
    ...over,
});

describe('analytics contract v0.35.0 consumer copy of payment_cycle', () => {
    it('carries the request and row fields', () => {
        expect(ids('GetPaymentCycleRequest')).toEqual({
            counterpartyIds: 1,
            organizationIds: 2,
            windowMonths: 3,
            asOf: 4,
            minDocuments: 5,
        });
        expect(ids('PaymentCycleRow')).toEqual({
            counterpartyId: 1,
            currency: 2,
            documentsPaid: 3,
            meanDays: 4,
            p50Days: 5,
            p90Days: 6,
            documentsUnpaid: 7,
            unpaidAmount: 8,
            insufficientData: 9,
        });
    });
});

describe('median payment cycle per counterparty', () => {
    it('takes the currency with the most paid documents and skips thin data', () => {
        const map = medianCycleByCounterparty([
            row({ counterpartyId: 'a', currency: 'RUB', documentsPaid: 5, p50Days: 2 }),
            row({ counterpartyId: 'a', currency: 'USD', documentsPaid: 9, p50Days: 7 }),
            row({ counterpartyId: 'b', insufficientData: true }),
        ]);
        expect(map.get('a')).toBe(7);
        expect(map.has('b')).toBe(false);
    });
});
