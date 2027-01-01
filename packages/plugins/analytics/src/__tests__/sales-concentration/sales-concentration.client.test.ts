import { describe, expect, it } from 'vitest';

import { OrderMetricsError } from '../../order-analytics/order-metrics.types';
import {
    loadService,
    toConcentrationResult,
} from '../../sales-concentration/sales-concentration.client';

describe('sales concentration client mapping', () => {
    it('parses the contract copy into a gRPC service with the method', () => {
        const Service = loadService();
        expect(Object.keys(Service.service)).toContain('GetSalesConcentration');
    });

    it('maps classes, counts and keeps the service figures untouched', () => {
        const result = toConcentrationResult({
            rows: [
                {
                    dimensionId: 'c1',
                    currency: '643',
                    rank: 1,
                    amount: '90.00',
                    share: '90.00',
                    cumulativeShare: '90.00',
                    abcClass: 'ABC_CLASS_A',
                },
            ],
            classes: [
                {
                    currency: '643',
                    abcClass: 'ABC_CLASS_B',
                    count: '2',
                    amount: '5.00',
                    share: '5.00',
                },
            ],
            totals: [
                { currency: '643', amount: '100.00', rankedCount: '3', notPositiveCount: '1' },
            ],
            unresolvedCurrencies: [],
        });
        expect(result.rows[0]).toMatchObject({ abcClass: 'A', share: '90.00', rank: 1 });
        expect(result.classes[0]).toMatchObject({ abcClass: 'B', count: 2 });
        expect(result.totals[0]).toMatchObject({ rankedCount: 3, notPositiveCount: 1 });
    });

    it('refuses an unknown class instead of guessing', () => {
        expect(() =>
            toConcentrationResult({
                rows: [
                    {
                        dimensionId: 'c1',
                        currency: '643',
                        rank: 1,
                        amount: '1.00',
                        share: '1.00',
                        cumulativeShare: '1.00',
                        abcClass: 'ABC_CLASS_UNSPECIFIED',
                    },
                ],
                classes: [],
                totals: [],
                unresolvedCurrencies: [],
            }),
        ).toThrow(OrderMetricsError);
    });
});
