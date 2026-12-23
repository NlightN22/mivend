import { ProductVariant, RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';

import { VARIANT_FACET_RELATIONS, toFacetsAndWeight } from '../../order-preload';

const ctx = { languageCode: 'en' } as unknown as RequestContext;

const categoryValue = {
    code: 'cat-1',
    facet: { code: 'category' },
    translations: [{ languageCode: 'en', name: 'Category one' }],
};

function variant(manufacturer: unknown): ProductVariant {
    return {
        facetValues: [],
        customFields: { unitWeightKg: 3, unitRatioToBase: 1 },
        product: { facetValues: [categoryValue], customFields: { manufacturer } },
    } as unknown as ProductVariant;
}

describe('toFacetsAndWeight manufacturer entry', () => {
    it('adds one synthetic manufacturer entry keyed by the manufacturer ERP id', () => {
        const { facetValues, weight } = toFacetsAndWeight(
            ctx,
            variant({ externalId: 'maker-1', name: 'Maker One' }),
        );
        expect(weight).toBe(3);
        expect(facetValues).toEqual([
            { facetCode: 'category', valueCode: 'cat-1', name: 'Category one' },
            { facetCode: 'manufacturer', valueCode: 'maker-1', name: 'Maker One' },
        ]);
    });

    it('uses an empty name, never the ERP id, when the manufacturer name is not known yet', () => {
        const { facetValues } = toFacetsAndWeight(
            ctx,
            variant({ externalId: 'maker-1', name: null }),
        );
        expect(facetValues.at(-1)).toEqual({
            facetCode: 'manufacturer',
            valueCode: 'maker-1',
            name: '',
        });
    });

    it.each([null, undefined])('adds nothing when the product has no manufacturer (%s)', value => {
        const { facetValues } = toFacetsAndWeight(ctx, variant(value));
        expect(facetValues.map(f => f.facetCode)).toEqual(['category']);
    });

    it('loads the manufacturer through the same variant query as the facets', () => {
        expect(VARIANT_FACET_RELATIONS).toContain('product.customFields.manufacturer');
    });
});

describe('toFacetsAndWeight weight', () => {
    const withFields = (customFields: object): ProductVariant =>
        ({
            facetValues: [],
            customFields,
            product: { facetValues: [], customFields: {} },
        }) as unknown as ProductVariant;

    it('reads the ERP sales unit weight per piece, not the legacy weight field', () => {
        const only = withFields({ unitWeightKg: 20, unitRatioToBase: 1 });
        expect(toFacetsAndWeight(ctx, only).weight).toBe(20);
        expect(
            toFacetsAndWeight(ctx, withFields({ unitWeightKg: 0.3, unitRatioToBase: 5 })).weight,
        ).toBeCloseTo(0.06);
        expect(toFacetsAndWeight(ctx, withFields({ weight: 20 })).weight).toBe(0);
    });
});
