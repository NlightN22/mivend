import { describe, expect, it } from 'vitest';
import {
    validateMarketingForm,
    type MarketingFormValues,
} from '../../utils/marketingFormValidation';

const valid: MarketingFormValues = {
    templateUuid: '',
    title: 'Spring',
    goal: '',
    budget: '',
    targetSales: '',
    fundingOwn: '',
    fundingSupplier: '',
    priceTypeCode: 'price-type-wholesale',
    priceTypeCodes: [],
    facetCode: 'group',
    facetValueCode: 'group-a',
    percent: '7',
    periodFrom: '2026-12-01',
    periodTo: '2027-01-01',
    justification: 'why',
    allCustomers: true,
    partnerId: '',
    counterpartyIds: [],
};

describe('validateMarketingForm', () => {
    it('refuses a cost split that is not 0 to 100 or does not make the whole, accepts none or one share', () => {
        expect(validateMarketingForm({ ...valid, fundingOwn: '40' })).toEqual({});
        expect(
            validateMarketingForm({ ...valid, fundingOwn: '40', fundingSupplier: '60' }),
        ).toEqual({});
        for (const shares of [
            { fundingOwn: '101' },
            { fundingOwn: '40', fundingSupplier: '50' },
            { fundingSupplier: 'x' },
        ]) {
            expect(validateMarketingForm({ ...valid, ...shares }).funding).toBe('fundingInvalid');
        }
    });

    it('accepts a complete form, goal and budget optional', () => {
        expect(validateMarketingForm(valid)).toEqual({});
        expect(validateMarketingForm({ ...valid, goal: 'growth', budget: '1000,50' })).toEqual({});
    });

    it('names every empty required field', () => {
        const errors = validateMarketingForm({
            ...valid,
            title: ' ',
            priceTypeCode: '',
            facetCode: '',
            facetValueCode: '',
            percent: '',
            periodFrom: '',
            justification: ' ',
        });
        expect(Object.keys(errors).sort()).toEqual(
            [
                'facetCode',
                'facetValueCode',
                'justification',
                'percent',
                'period',
                'priceTypeCode',
                'title',
            ].sort(),
        );
    });

    it('asks for a partner and its counterparties unless the activity is for all customers', () => {
        const named = { ...valid, allCustomers: false };
        expect(validateMarketingForm(named)).toEqual({ partnerId: 'partnerRequired' });
        expect(validateMarketingForm({ ...named, partnerId: '3' })).toEqual({
            counterpartyIds: 'counterpartiesRequired',
        });
        expect(validateMarketingForm({ ...named, partnerId: '3', counterpartyIds: ['1'] })).toEqual(
            {},
        );
    });

    it('separates a missing percent from one out of range', () => {
        expect(validateMarketingForm({ ...valid, percent: '0' }).percent).toBe('percentInvalid');
        expect(validateMarketingForm({ ...valid, percent: '101' }).percent).toBe('percentInvalid');
        expect(validateMarketingForm({ ...valid, percent: '' }).percent).toBe('percentRequired');
    });

    it('refuses an end before the start, a long goal and a malformed budget', () => {
        expect(
            validateMarketingForm({ ...valid, periodFrom: '2027-02-01', periodTo: '2027-01-01' })
                .period,
        ).toBe('periodInvalid');
        expect(validateMarketingForm({ ...valid, goal: 'g'.repeat(301) }).goal).toBe('goalTooLong');
        expect(validateMarketingForm({ ...valid, budget: '-5' }).budget).toBe('budgetInvalid');
        expect(validateMarketingForm({ ...valid, targetSales: '1 000' }).targetSales).toBe(
            'targetSalesInvalid',
        );
        expect(validateMarketingForm({ ...valid, targetSales: '2500,5' })).toEqual({});
    });

    it('judges a fixed price by its price and by products or a group', () => {
        const fixed = { ...valid, benefitType: 'fixed-price', percent: '', fixedPrice: '120,50' };
        expect(validateMarketingForm(fixed)).toEqual({});
        expect(
            validateMarketingForm({
                ...fixed,
                facetCode: '',
                facetValueCode: '',
                productIds: ['4'],
            }),
        ).toEqual({});
        expect(
            validateMarketingForm({ ...fixed, facetCode: '', facetValueCode: '' }).facetCode,
        ).toBe('productGroup');
        expect(validateMarketingForm({ ...fixed, fixedPrice: '0' }).quantityMechanic).toBe(
            'fixedPriceInvalid',
        );
    });
});
