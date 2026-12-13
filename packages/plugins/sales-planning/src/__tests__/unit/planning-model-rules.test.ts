import { describe, expect, it } from 'vitest';
import { UserInputError } from '@vendure/core';

import {
    assertDimensions,
    dimensionProblems,
    type KindDimensionRule,
    type ModelDimensionInput,
} from '../../planning-model/planning-model-rules';

const rule = (dimension: string, required: boolean, isPeriod = false): KindDimensionRule => ({
    dimension,
    required,
    isPeriod,
});
const TERRITORY_KIND = [
    rule('month', true, true),
    rule('department', true),
    rule('territory', false),
    rule('brand', false),
];
const dim = (dimension: string, required = false): ModelDimensionInput => ({
    dimension,
    required,
});

describe('planning model dimension rules', () => {
    it('accepts the period first, the required dimensions and any allowed optional ones', () => {
        expect(
            dimensionProblems(TERRITORY_KIND, [dim('month', true), dim('department', true)]),
        ).toEqual([]);
        expect(
            dimensionProblems(TERRITORY_KIND, [
                dim('month', true),
                dim('department', true),
                dim('brand'),
                dim('territory', true),
            ]),
        ).toEqual([]);
    });

    it('refuses a dimension the kind does not allow', () => {
        expect(
            dimensionProblems(TERRITORY_KIND, [
                dim('month', true),
                dim('department', true),
                dim('partner'),
            ]),
        ).toEqual(['Dimension partner is not allowed for this kind']);
    });

    it('refuses a missing required dimension and a required one marked optional', () => {
        expect(dimensionProblems(TERRITORY_KIND, [dim('month', true)])).toEqual([
            'Dimension department is missing',
        ]);
        expect(
            dimensionProblems(TERRITORY_KIND, [dim('month', true), dim('department', false)]),
        ).toEqual(['Dimension department is required by this kind']);
    });

    it('refuses a duplicate dimension', () => {
        expect(
            dimensionProblems(TERRITORY_KIND, [
                dim('month', true),
                dim('department', true),
                dim('brand'),
                dim('brand'),
            ]),
        ).toEqual(['Dimension brand is given twice']);
    });

    it('wants the period dimension first, not later in the key', () => {
        expect(
            dimensionProblems(TERRITORY_KIND, [dim('department', true), dim('month', true)]),
        ).toEqual(['The period dimension month must come first']);
        expect(dimensionProblems(TERRITORY_KIND, [])).toEqual([
            'Dimension month is missing',
            'Dimension department is missing',
            'The period dimension month must come first',
        ]);
    });

    it('raises one user input error naming every problem', () => {
        expect(() => assertDimensions(TERRITORY_KIND, [dim('partner')])).toThrow(UserInputError);
        expect(() => assertDimensions(TERRITORY_KIND, [dim('partner')])).toThrow(
            /not allowed.*missing/,
        );
    });
});
