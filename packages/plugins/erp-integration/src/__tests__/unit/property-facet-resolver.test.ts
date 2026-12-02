import { describe, expect, it } from 'vitest';

import { referencedIds, resolveSetFacets, toSetRows } from '../../property-facet-resolver';
import type { PropertyDef, ValueDef } from '../../property-facet-resolver';

const props = (entries: Array<[string, PropertyDef]>): Map<string, PropertyDef> => new Map(entries);
const vals = (entries: Array<[string, ValueDef]>): Map<string, ValueDef> => new Map(entries);
const value = (name: string, extra: Partial<ValueDef> = {}): ValueDef => ({
    name,
    isActive: true,
    memberIds: null,
    ...extra,
});

describe('resolveSetFacets', () => {
    const properties = props([['p1', { name: 'Type', isActive: true }]]);

    it('maps a plain value reference to its property name and value name', () => {
        const pairs = resolveSetFacets(
            [{ propertyId: 'p1', valueId: 'v1' }],
            properties,
            vals([['v1', value('Synthetic')]]),
        );
        expect(pairs).toEqual([{ key: 'Type', value: 'Synthetic' }]);
    });

    it('expands a multiple value into one pair per active member, not its own name', () => {
        const pairs = resolveSetFacets(
            [{ propertyId: 'p1', valueId: 'm' }],
            properties,
            vals([
                ['m', value('Combined', { memberIds: ['a', 'b', 'gone'] })],
                ['a', value('A')],
                ['b', value('B', { isActive: false })],
            ]),
        );
        expect(pairs).toEqual([{ key: 'Type', value: 'A' }]);
    });

    it('skips an unknown value id, an inactive or unknown property and a nameless property', () => {
        const rows = [
            { propertyId: 'p1', valueId: 'missing' },
            { propertyId: 'off', valueId: 'v1' },
            { propertyId: 'unknown', valueId: 'v1' },
            { propertyId: 'blank', valueId: 'v1' },
        ];
        const pairs = resolveSetFacets(
            rows,
            props([
                ['p1', { name: 'Type', isActive: true }],
                ['off', { name: 'Off', isActive: false }],
                ['blank', { name: ' ', isActive: true }],
            ]),
            vals([['v1', value('X')]]),
        );
        expect(pairs).toEqual([]);
    });

    it('does not link number, string and boolean rows: free text is stored but not facetable', () => {
        const pairs = resolveSetFacets(
            [
                { propertyId: 'p1', text: '5' },
                { propertyId: 'p1', text: 'part-123' },
            ],
            properties,
            vals([]),
        );
        expect(pairs).toEqual([]);
    });

    it('drops a value name longer than a facet value code and duplicates of one pair', () => {
        const pairs = resolveSetFacets(
            [
                { propertyId: 'p1', valueId: 'long' },
                { propertyId: 'p1', valueId: 'a' },
                { propertyId: 'p1', valueId: 'a-again' },
            ],
            properties,
            vals([
                ['long', value('x'.repeat(256))],
                ['a', value('A')],
                ['a-again', value('A')],
            ]),
        );
        expect(pairs).toEqual([{ key: 'Type', value: 'A' }]);
    });

    it('gives nothing for an empty set', () => {
        expect(resolveSetFacets([], properties, vals([]))).toEqual([]);
    });
});

describe('toSetRows', () => {
    it('reads reference, number, string and boolean values and ignores rows without a property', () => {
        const rows = toSetRows([
            { lineNumber: 1, property: { id: 'p1' }, referenceValue: { id: 'v1', type: 't' } },
            { lineNumber: 2, property: { id: 'p2' }, numberValue: 12.5 },
            { lineNumber: 3, property: { id: 'p3' }, stringValue: 'text' },
            { lineNumber: 4, property: { id: 'p4' }, boolValue: false },
            { lineNumber: 5, referenceValue: { id: 'v9' } },
            { lineNumber: 6, property: { id: 'p5' } },
        ]);
        expect(rows).toEqual([
            { propertyId: 'p1', valueId: 'v1' },
            { propertyId: 'p2', text: '12.5' },
            { propertyId: 'p3', text: 'text' },
            { propertyId: 'p4', text: 'false' },
        ]);
    });

    it('is empty for a non-array', () => {
        expect(toSetRows(undefined)).toEqual([]);
    });
});

describe('referencedIds', () => {
    it('lists distinct property and value ids', () => {
        const ids = referencedIds([
            { propertyId: 'p1', valueId: 'v1' },
            { propertyId: 'p1', valueId: 'v2' },
            { propertyId: 'p2', text: 'x' },
        ]);
        expect(ids).toEqual({ propertyIds: ['p1', 'p2'], valueIds: ['v1', 'v2'] });
    });
});
