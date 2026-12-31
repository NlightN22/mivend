import { describe, expect, it } from 'vitest';

import { fit, ruleText, type RuleNames } from '../../slice-set/slice-set-rule-text';

const names: RuleNames = {
    collections: new Map([
        [1, 'Group A'],
        [2, 'Group B'],
    ]),
    manufacturers: new Map([[5, 'Maker']]),
    facetValues: new Map([[9, 'Color = Red']]),
    products: new Map([[7, 'Item']]),
};

describe('slice set rule text', () => {
    it('names the conditions, never ids, ORs inside one condition', () => {
        const text = ruleText(false, { collectionIds: [1, 2], manufacturerIds: [5] }, names);
        expect(text).toBe('Включить: Группа товаров: Group A или Group B; Бренд: Maker');
        expect(text).not.toMatch(/\b[125]\b/);
    });

    it('marks an exclusion and renders properties, name part and characteristics', () => {
        const text = ruleText(
            true,
            {
                properties: [[9]],
                namePart: 'foo',
                characteristics: [{ key: 'w', kind: 'number', min: 1, max: 3 }],
                productIds: [7],
            },
            names,
        );
        expect(text).toBe(
            'Исключить: Свойство: Color = Red; Название содержит "foo"; w от 1 до 3; Товар: Item',
        );
    });

    it('drops an id the masters no longer hold and caps the length', () => {
        expect(ruleText(false, { collectionIds: [404] }, names)).toBe('Включить: Все товары');
        const long = ruleText(false, { namePart: 'x'.repeat(900) }, names);
        expect(long).toHaveLength(500);
        expect(long.endsWith('…')).toBe(true);
        expect(fit('   ', 300, 'none')).toBe('none');
    });
});
