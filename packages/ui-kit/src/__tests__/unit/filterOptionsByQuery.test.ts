import { describe, expect, it } from 'vitest';
import { filterOptionsByQuery } from '../../components/MvColumnFilter/filterOptionsByQuery';

const OPTIONS = [
    { value: 'a', label: 'Sales' },
    { value: 'b', label: 'Stock' },
    { value: 'c', label: 'Purchasing' },
];

describe('filterOptionsByQuery', () => {
    it('returns every option for a blank query', () => {
        expect(filterOptionsByQuery(OPTIONS, '  ')).toEqual(OPTIONS);
    });

    it('matches labels case-insensitively as a substring', () => {
        expect(filterOptionsByQuery(OPTIONS, 'STOC').map(o => o.value)).toEqual(['b']);
        expect(filterOptionsByQuery(OPTIONS, 'ing').map(o => o.value)).toEqual(['c']);
    });

    it('treats yo as ye', () => {
        const options = [{ value: 'x', label: 'Ёлка' }];
        expect(filterOptionsByQuery(options, 'елка')).toEqual(options);
        expect(filterOptionsByQuery(options, 'ЁЛ')).toEqual(options);
    });

    it('forgives the keyboard layout and transliteration', () => {
        const options = [
            { value: 'x', label: 'Москва' },
            { value: 'y', label: 'Stock' },
        ];
        expect(filterOptionsByQuery(options, 'vjcrdf').map(o => o.value)).toEqual(['x']);
        expect(filterOptionsByQuery(options, 'ыещсл').map(o => o.value)).toEqual(['y']);
        expect(filterOptionsByQuery(options, 'moskva').map(o => o.value)).toEqual(['x']);
    });

    it('puts prefix matches before substring matches', () => {
        const options = [
            { value: 'a', label: 'Big stock' },
            { value: 'b', label: 'Stock' },
        ];
        expect(filterOptionsByQuery(options, 'stock').map(o => o.value)).toEqual(['b', 'a']);
    });

    it('returns nothing when no label matches', () => {
        expect(filterOptionsByQuery(OPTIONS, 'nothing here')).toEqual([]);
    });
});
