import { describe, expect, it } from 'vitest';

import { documentRuleErpId, priceTypesOf, typedRuleErpId } from '../../ladder-rules';

describe('rules of a document filed for several price types', () => {
    it('maps every type, step and part suffix back to the document id', () => {
        const id = 'portal-1f2e';
        const forms = [
            id,
            `${id}:step-2`,
            `${id}:part-3`,
            typedRuleErpId(id, 'price-type-retail'),
            `${typedRuleErpId(id, 'price-type-retail')}:step-1`,
            `${typedRuleErpId(id, 'price-type-vip')}:part-2`,
        ];
        expect(new Set(forms.map(documentRuleErpId))).toEqual(new Set([id]));
    });

    it('leaves an id without such a suffix alone', () => {
        expect(documentRuleErpId('erp-rule-7')).toBe('erp-rule-7');
        expect(documentRuleErpId('portal-a:other-1')).toBe('portal-a:other-1');
    });

    it('lists the first type once and then the others, without repeats', () => {
        expect(priceTypesOf({ priceTypeCode: 'a' })).toEqual(['a']);
        expect(priceTypesOf({ priceTypeCode: 'a', priceTypeCodes: null })).toEqual(['a']);
        expect(priceTypesOf({ priceTypeCode: 'a', priceTypeCodes: ['a'] })).toEqual(['a']);
        expect(priceTypesOf({ priceTypeCode: 'b', priceTypeCodes: ['a', 'b', 'c', 'a'] })).toEqual([
            'b',
            'a',
            'c',
        ]);
    });
});
