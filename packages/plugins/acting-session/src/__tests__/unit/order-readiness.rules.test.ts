import { describe, expect, it } from 'vitest';

import { evaluateReadiness } from '../../order-readiness.rules';
import type { ReadinessFacts } from '../../order-readiness.rules';

const ok: ReadinessFacts = {
    isActive: true,
    erpId: 'erp-1',
    inn: '7700000000',
    legalName: 'Counterparty LLC',
    legalAddress: 'Address 1',
    hasContract: true,
    contractOrganizationId: 'org-1',
    contractPriceTypeId: 'price-type-wholesale',
    priceTypeActive: true,
    hasPartner: true,
    hasTradingPoint: true,
    tradingPointValid: true,
};
const codes = (facts: Partial<ReadinessFacts>): string[] =>
    evaluateReadiness({ ...ok, ...facts }).map(i => `${i.severity}:${i.code}`);

describe('evaluateReadiness', () => {
    it('reports nothing for a complete counterparty', () => {
        expect(codes({})).toEqual([]);
    });

    it('lists missing requisites as warnings', () => {
        expect(codes({ inn: ' ', legalName: null, legalAddress: '' })).toEqual([
            'warning:missing-inn',
            'warning:missing-legal-name',
            'warning:missing-legal-address',
        ]);
    });

    it('reports blocking errors for inactive, no ERP id, no usable contract', () => {
        expect(codes({ isActive: false, erpId: '', hasContract: false })).toEqual([
            'error:counterparty-inactive',
            'error:counterparty-without-erp-id',
            'error:no-usable-contract',
        ]);
    });

    it('checks the contract organization and price type only when a contract exists', () => {
        expect(codes({ contractOrganizationId: null, contractPriceTypeId: null })).toEqual([
            'error:contract-without-organization',
            'warning:contract-without-price-type',
        ]);
        expect(codes({ priceTypeActive: false })).toEqual(['warning:price-type-inactive']);
        expect(codes({ hasContract: false })).toEqual(['error:no-usable-contract']);
    });

    it('treats partner and trading point gaps as warnings and an invalid chosen point as an error', () => {
        expect(codes({ hasPartner: false, hasTradingPoint: false })).toEqual([
            'warning:no-partner',
            'warning:no-trading-point',
        ]);
        expect(codes({ tradingPointValid: false })).toEqual(['error:trading-point-invalid']);
    });
});
