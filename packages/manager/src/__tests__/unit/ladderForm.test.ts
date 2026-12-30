import { describe, expect, it } from 'vitest';
import { ladderErrors, ladderFromValue, ladderToValue } from '../../utils/ladderForm';
import { validateMarketingForm } from '../../utils/marketingFormValidation';

describe('ladder form', () => {
    it('sends an amount in minor units and a weight as typed, and reads them back', () => {
        const amount = { metric: 'amount', steps: [{ threshold: '1000,50', rate: '5' }] };
        const value = ladderToValue(amount);
        expect(value).toEqual({ metric: 'amount', steps: [{ threshold: 100050, percent: 5 }] });
        expect(ladderFromValue(value!).steps).toEqual([{ threshold: '1000.5', rate: '5' }]);
        const weight = { metric: 'weight', steps: [{ threshold: '0.5', rate: '3' }] };
        expect(ladderToValue(weight)?.steps).toEqual([{ threshold: 0.5, percent: 3 }]);
    });

    it('points at the control that breaks the ladder', () => {
        const form = {
            metric: 'weight',
            steps: [
                { threshold: '100', rate: '5' },
                { threshold: '100', rate: '5' },
                { threshold: '', rate: '2.5' },
            ],
        };
        expect(ladderErrors(form)).toEqual({
            'step-1-threshold': 'ascending',
            'step-1-rate': 'rising',
            'step-2-threshold': 'required',
            'step-2-rate': 'percent',
        });
        expect(ladderToValue(form)).toBeNull();
    });

    it('keeps every step inside the template range', () => {
        const form = { metric: 'weight', steps: [{ threshold: '1', rate: '9' }] };
        expect(ladderErrors(form, { min: null, max: 8 })).toEqual({ 'step-0-rate': 'range' });
    });
});

describe('marketing form with a ladder', () => {
    const filled = {
        templateUuid: '',
        title: 'Spring',
        goal: '',
        budget: '',
        targetSales: '',
        fundingOwn: '',
        fundingSupplier: '',
        priceTypeCode: 'price-type-wholesale',
        priceTypeCodes: [],
        facetCode: 'brand',
        facetValueCode: 'acme',
        percent: '',
        periodFrom: '2030-01-01',
        periodTo: '2030-02-01',
        justification: 'season',
        allCustomers: true,
        partnerId: '',
        counterpartyIds: [],
        benefitType: 'ladder',
    };

    it('asks for the steps instead of the percent', () => {
        const good = { metric: 'weight', steps: [{ threshold: '100', rate: '5' }] };
        expect(validateMarketingForm({ ...filled, ladder: good })).toEqual({});
        const empty = { metric: 'weight', steps: [{ threshold: '', rate: '' }] };
        expect(validateMarketingForm({ ...filled, ladder: empty })).toEqual({
            ladder: 'ladderInvalid',
        });
    });
});
