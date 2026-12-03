import { describe, expect, it } from 'vitest';

import { toTypedCharacteristicEntries } from '../../typed-characteristic-filters';
import { SearchCharacteristicKindsResolver } from '../../search-characteristic-kinds.resolver';
import { mapSearchInputToResolveQueryRequest, hasBrowseCriteria } from '../../query-mapper';

const none = { manufacturer: [] as string[], characteristics: [], unsatisfiable: false };

describe('toTypedCharacteristicEntries', () => {
    it('maps each kind to its payload', () => {
        expect(
            toTypedCharacteristicEntries([
                { key: 'Material', kind: 'text', contains: ' Steel ' },
                { key: 'Diameter', kind: 'number', min: 10, max: 20.5 },
                { key: 'Weight', kind: 'number', max: 5 },
                { key: 'Waterproof', kind: 'boolean', value: false },
            ]),
        ).toEqual([
            { key: 'Material', kind: 'text', contains: 'Steel' },
            { key: 'Diameter', kind: 'number', min: 10, max: 20.5 },
            { key: 'Weight', kind: 'number', max: 5 },
            { key: 'Waterproof', kind: 'boolean', value: false },
        ]);
    });

    it.each([
        [{ key: 'a', kind: 'text', contains: '  ' }],
        [{ key: 'a', kind: 'text', contains: 'x'.repeat(201) }],
        [{ key: 'a', kind: 'number' }],
        [{ key: 'a', kind: 'number', min: 5, max: 1 }],
        [{ key: 'a', kind: 'number', min: Infinity }],
        [{ key: 'a', kind: 'boolean' }],
        [{ key: 'a', kind: 'exact' }],
        [{ key: 'a' }],
        [{ key: '', kind: 'boolean', value: true }],
    ] as const)('rejects %j', f => {
        expect(() => toTypedCharacteristicEntries([f as never])).toThrow(/characteristic filter/);
    });

    it('rejects more than 50 entries', () => {
        const many = Array.from({ length: 51 }, () => ({ key: 'a', kind: 'boolean', value: true }));
        expect(() => toTypedCharacteristicEntries(many as never)).toThrow(/At most 50/);
    });
});

describe('typed filters in the request', () => {
    const typed = [{ key: 'Diameter', kind: 'number' as const, min: 1 }];

    it('merges with exact entries and counts as browse criteria', () => {
        const request = mapSearchInputToResolveQueryRequest(
            { characteristicFilters: typed },
            { ...none, characteristics: [{ key: 'Color', normalized: 'red' }] as never },
        );
        expect(request.filters?.characteristics).toEqual([
            { key: 'Color', normalized: 'red' },
            { key: 'Diameter', kind: 'number', min: 1 },
        ]);
        expect(
            hasBrowseCriteria(
                mapSearchInputToResolveQueryRequest({ characteristicFilters: typed }, none),
            ),
        ).toBe(true);
    });

    it('throws on an invalid entry instead of sending an unfiltered request', () => {
        expect(() =>
            mapSearchInputToResolveQueryRequest(
                { characteristicFilters: [{ key: 'a', kind: 'number' }] },
                none,
            ),
        ).toThrow();
    });
});

describe('SearchCharacteristicKindsResolver', () => {
    const resolver = new SearchCharacteristicKindsResolver();

    it('passes the external kinds through', () => {
        const kinds = [{ key: 'Diameter', kind: 'number' as const, count: 3, min: 1, max: 9 }];
        expect(resolver.characteristicKinds({ characteristicKinds: kinds })).toEqual(kinds);
    });

    it('returns an empty list for the internal backend (typed filters ignored)', () => {
        expect(resolver.characteristicKinds({})).toEqual([]);
    });
});
