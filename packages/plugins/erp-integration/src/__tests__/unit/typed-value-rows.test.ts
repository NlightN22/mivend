import { describe, expect, it } from 'vitest';

import { toTypedRows } from '../../typed-value-rows';

const prop = (id: string) => ({ property: { id } });

describe('toTypedRows', () => {
    it('maps string, number and boolean rows and skips reference rows', () => {
        const rows = toTypedRows([
            { ...prop('a'), stringValue: ' red ' },
            { ...prop('b'), numberValue: 2.5 },
            { ...prop('c'), boolValue: false },
            { ...prop('d'), referenceValue: { id: 'v' } },
        ]);
        expect(
            rows.map(r => [r.propertyId, r.kind, r.textValue, r.numberValue, r.boolValue]),
        ).toEqual([
            ['a', 'text', 'red', null, null],
            ['b', 'number', null, '2.5', null],
            ['c', 'boolean', null, null, false],
        ]);
    });

    it('keeps several values of one property and drops exact duplicates', () => {
        const rows = toTypedRows([
            { ...prop('a'), stringValue: 'x' },
            { ...prop('a'), stringValue: 'y' },
            { ...prop('a'), stringValue: 'x' },
        ]);
        expect(rows).toHaveLength(2);
        expect(new Set(rows.map(r => r.valueKey)).size).toBe(2);
    });

    it('ignores bad types, empty text, missing property and non-arrays', () => {
        expect(toTypedRows('x')).toEqual([]);
        expect(
            toTypedRows([
                null,
                { stringValue: 'orphan' },
                { ...prop('a'), numberValue: '5' },
                { ...prop('a'), numberValue: Number.NaN },
                { ...prop('a'), stringValue: '   ' },
                { ...prop('a'), boolValue: 'true' },
                { ...prop(''), stringValue: 'z' },
            ]),
        ).toEqual([]);
    });
});
