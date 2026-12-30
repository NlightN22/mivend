import { describe, expect, it } from 'vitest';

import {
    blankSpecialTermsForm,
    firstErrorField,
    toDraftInput,
    toGrantInput,
    validateSpecialTerms,
} from '../../components/special-terms/specialTermsForm';
import { fundingSharesToInput } from '../../utils/rebateFunding';

const filled = () => ({
    ...blankSpecialTermsForm(),
    priceTypeCode: 'WHOLESALE',
    percent: '5',
    commitmentLevel: 'own',
    validFrom: '2099-01-01',
    validTo: '2099-02-01',
    justification: 'Volume held steady',
    partnerId: '4',
    counterpartyIds: ['11'],
});

describe('funding shares of the special terms form', () => {
    it('sends none as nulls and stated shares as numbers, in the filing and in the draft', () => {
        expect(toGrantInput(filled(), null)).toMatchObject({
            fundingOwnPercent: null,
            fundingSupplierPercent: null,
        });
        const form = { ...filled(), fundingOwn: '12,5', fundingSupplier: '87.5' };
        const expected = { fundingOwnPercent: 12.5, fundingSupplierPercent: 87.5 };
        expect(toGrantInput(form, null)).toMatchObject(expected);
        expect(toDraftInput(form, null)).toMatchObject(expected);
    });

    it('blocks a draft and a filing with a split that is out of range or does not make the whole', () => {
        for (const shares of [{ fundingOwn: '101' }, { fundingOwn: '40', fundingSupplier: '50' }]) {
            const form = { ...filled(), ...shares };
            for (const mode of ['draft', 'submit'] as const) {
                const errors = validateSpecialTerms(form, mode);
                expect(errors.funding).toBe('fundingInvalid');
                expect(firstErrorField(errors)).toBe('funding');
            }
        }
        expect(
            validateSpecialTerms({ ...filled(), fundingOwn: '30' }, 'submit').funding,
        ).toBeUndefined();
    });

    it('reads one share alone', () => {
        expect(fundingSharesToInput({ fundingOwn: '', fundingSupplier: '25' })).toEqual({
            fundingOwnPercent: null,
            fundingSupplierPercent: 25,
        });
    });
});
