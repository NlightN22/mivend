import { describe, expect, it } from 'vitest';
import en from '../../i18n/en/catalog';
import ru from '../../i18n/ru/catalog';

describe('built-in facet group titles', () => {
    it('manufacturer has a title in both languages, not the raw facet code', () => {
        expect(ru.catalogFacets.groups.manufacturer).toBe('Производитель');
        expect(en.catalogFacets.groups.manufacturer).toBe('Manufacturer');
    });

    it('both languages translate the same set of group codes', () => {
        expect(Object.keys(ru.catalogFacets.groups).sort()).toEqual(
            Object.keys(en.catalogFacets.groups).sort(),
        );
    });
});
