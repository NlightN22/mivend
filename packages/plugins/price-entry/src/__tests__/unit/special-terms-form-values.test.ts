import { describe, expect, it } from 'vitest';
import { SPECIAL_TERMS_FORM_CODES } from '@mivend/plugin-rebate';

import { COMMITMENT_MISS_ACTIONS } from '../../discount-grant.types';
import {
    BLANK_LINE,
    consequenceText,
    blankValues,
    formValues,
    type FormSource,
} from '../../special-terms-form/special-terms-form-values';

const SOURCE: FormSource = {
    number: '1000000042',
    issueDate: '2027-01-10',
    title: 'Example terms',
    validFrom: '2027-01-01',
    validTo: '2027-03-31',
    benefitType: 'additional-discount',
    percent: 5,
    fixedPrice: null,
    currencyCode: 'RUB',
    goods: { ru: 'весь ассортимент', en: 'the whole range' },
    counterpartyNames: ['Customer A', 'Customer B'],
    partnerName: 'Partner One',
    partnerTaxId: '1111111111',
    contractNumber: '1000000007',
    commitment: {
        number: '1000000009',
        kind: 'amount',
        target: '500000',
        currency: 'RUB',
        validTo: '2027-03-31',
    },
    commitmentExceptionReason: null,
    missAction: 'recalculate',
    organization: {
        legalName: 'Example Seller',
        inn: '0000000000',
        legalAddress: 'Example Street 1',
    },
};

describe('special terms form values', () => {
    it('fills exactly the codes the template kind declares', () => {
        expect(Object.keys(formValues(SOURCE)).sort()).toEqual(
            [...SPECIAL_TERMS_FORM_CODES].sort(),
        );
        expect(Object.keys(blankValues()).sort()).toEqual([...SPECIAL_TERMS_FORM_CODES].sort());
    });

    it('words a ladder as conditional steps, not as one flat percent', () => {
        const v = formValues({
            ...SOURCE,
            percent: 7,
            ladder: {
                metric: 'weight',
                steps: [
                    { threshold: 100, percent: 3 },
                    { threshold: 1000, percent: 7 },
                ],
            },
        });
        expect(v.benefitTextEn).toBe(
            'an additional discount by steps within one order: from 100 kg 3%; from 1000 kg 7%',
        );
        expect(v.benefitTextRu).toBe(
            'дополнительная скидка по ступеням в одном заказе: от 100 кг 3%; от 1000 кг 7%',
        );
    });

    it('names the currency of an amount ladder', () => {
        const v = formValues({
            ...SOURCE,
            currencyCode: 'RUB',
            ladder: { metric: 'amount', steps: [{ threshold: 100000, percent: 5 }] },
        });
        expect(v.benefitTextEn).toContain('from 1000 RUB 5%');
    });

    it('words the benefit, the goal and the consequence in both languages', () => {
        const v = formValues(SOURCE);
        expect(v.benefitTextRu).toBe('дополнительная скидка 5%');
        expect(v.benefitTextEn).toBe('an additional discount of 5%');
        expect(v.commitmentGoalTextRu).toBe('закупить не менее 500000 RUB до 2027-03-31');
        expect(v.commitmentGoalTextEn).toBe('buy at least 500000 RUB by 2027-03-31');
        expect(v.consequenceTextEn).toBe('the terms are recalculated without the discount');
        expect(v.counterpartiesText).toBe('Customer A; Customer B');
    });

    it('states a missing commitment with its exception reason, and a fixed price in major units', () => {
        const v = formValues({
            ...SOURCE,
            commitment: null,
            commitmentExceptionReason: 'new customer',
            benefitType: 'fixed-price',
            fixedPrice: 12550,
            missAction: null,
        });
        expect(v.commitmentGoalTextEn).toBe('no commitment is set: new customer');
        expect(v.benefitTextRu).toBe('фиксированная цена 125.5 RUB за единицу');
        expect(v.consequenceTextRu).toBe('последствия не указаны');
        expect(v.commitmentNumber).toBe('—');
    });

    it('leaves a source without data out, and a blank form is only lines to fill in', () => {
        expect(formValues({ ...SOURCE, organization: null }).organizationLegalName).toBeUndefined();
        expect(Object.values(blankValues()).every(x => x === BLANK_LINE)).toBe(true);
    });

    it('words every commitment miss action', () => {
        for (const action of COMMITMENT_MISS_ACTIONS) {
            expect(consequenceText(action).en).not.toBe('the consequence is not stated');
        }
    });
});
