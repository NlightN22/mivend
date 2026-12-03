import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ref } from 'vue';
import {
    parseConditions,
    removeCondition,
    serializeConditions,
    setCondition,
    toCharacteristicFilters,
    toFields,
    toValues,
    type CharacteristicCondition,
} from '../../composables/characteristicFilters';
import {
    buildActiveFilterChips,
    clearRefinementFilters,
    removeFilterChip,
} from '../../composables/useActiveFilterChips';
import type { FilterState } from '../../composables/useProductList';

const shopApiMock = vi.fn();
vi.mock('../../api/client', () => ({ shopApi: (...args: unknown[]) => shopApiMock(...args) }));
vi.stubGlobal('localStorage', {
    getItem: () => null,
    setItem: () => undefined,
    removeItem: () => undefined,
});

const conditions: CharacteristicCondition[] = [
    { key: 'Length', kind: 'number', min: 5, max: null },
    { key: 'Waterproof', kind: 'boolean', value: false },
    { key: 'Material', kind: 'text', contains: 'steel' },
];

describe('characteristic conditions', () => {
    it('round-trips through the URL value', () => {
        expect(parseConditions(serializeConditions(conditions))).toEqual(conditions);
    });

    it('omits an empty list and ignores malformed or inactive URL values', () => {
        expect(serializeConditions([])).toBeUndefined();
        expect(parseConditions(undefined)).toEqual([]);
        expect(parseConditions('not json')).toEqual([]);
        expect(
            parseConditions(
                JSON.stringify([
                    { key: 'a', kind: 'number', min: null, max: null },
                    { key: 'b', kind: 'text', contains: ' ' },
                    { key: 'c', kind: 'boolean', value: 'yes' },
                    { key: 'Length', kind: 'number', min: 1 },
                    { key: 'Length', kind: 'number', min: 2 },
                ]),
            ),
        ).toEqual([{ key: 'Length', kind: 'number', min: 1, max: null }]);
    });

    it('replaces a condition by key and drops it when it becomes inactive', () => {
        const next = setCondition(conditions, { key: 'Length', kind: 'number', min: 7, max: 9 });
        expect(next.find(c => c.key === 'Length')).toMatchObject({ min: 7, max: 9 });
        const cleared = setCondition(next, { key: 'Material', kind: 'text', contains: '  ' });
        expect(cleared.map(c => c.key)).toEqual(['Waterproof', 'Length']);
        expect(removeCondition(conditions, 'Waterproof')).toHaveLength(2);
    });

    it('maps to GraphQL input only when the backend supports it', () => {
        expect(toCharacteristicFilters(conditions, true)).toEqual([
            { key: 'Length', kind: 'number', min: 5, max: null },
            { key: 'Waterproof', kind: 'boolean', value: false },
            { key: 'Material', kind: 'text', contains: 'steel' },
        ]);
        expect(toCharacteristicFilters(conditions, false)).toBeUndefined();
        expect(toCharacteristicFilters([], true)).toBeUndefined();
    });

    it('renders only number, boolean and text kinds and exposes values by key', () => {
        const fields = toFields([
            { key: 'Length', kind: 'number', min: 1, max: 9 },
            { key: 'Brand', kind: 'reference' },
            { key: 'Waterproof', kind: 'boolean' },
        ]);
        expect(fields.map(f => f.key)).toEqual(['Length', 'Waterproof']);
        expect(toValues(conditions)).toEqual({
            Length: { min: 5, max: null },
            Waterproof: { value: false },
            Material: { contains: 'steel' },
        });
    });
});

describe('active filter chips for characteristics', () => {
    const base: FilterState = {
        facetValueIds: [],
        inStock: false,
        priceMin: null,
        priceMax: null,
        characteristics: conditions,
    };
    const labels = {
        inStock: 'In stock',
        price: () => 'price',
        characteristic: (c: CharacteristicCondition) => `cf ${c.key}`,
    };

    it('builds, removes and clears characteristic chips', () => {
        expect(buildActiveFilterChips(base, [], labels).map(c => c.key)).toEqual([
            'cf:Length',
            'cf:Waterproof',
            'cf:Material',
        ]);
        expect(removeFilterChip(base, 'cf:Waterproof').characteristics).toHaveLength(2);
        expect(clearRefinementFilters(base, []).characteristics).toEqual([]);
    });
});

describe('invalid characteristic conditions', () => {
    const inverted: CharacteristicCondition = { key: 'L', kind: 'number', min: 9, max: 2 };
    const long: CharacteristicCondition = { key: 'M', kind: 'text', contains: 'x'.repeat(201) };

    it('never sends or parses an inverted range, an over-long text or non-finite numbers', () => {
        expect(toCharacteristicFilters([inverted, long], true)).toBeUndefined();
        expect(parseConditions(JSON.stringify([inverted, long]))).toEqual([]);
        expect(
            parseConditions(
                '[{"key":"L","kind":"number","min":1e999},{"key":"K","kind":"number","min":1,"max":1}]',
            ).map(c => c.key),
        ).toEqual(['K']);
    });

    it('shows no characteristic chips without a chip label (capability off)', () => {
        const filters: FilterState = {
            facetValueIds: [],
            inStock: false,
            priceMin: null,
            priceMax: null,
            characteristics: conditions,
        };
        const labels = { inStock: 'In stock', price: () => 'price' };
        expect(buildActiveFilterChips(filters, [], labels)).toEqual([]);
    });
});

describe('useProductList typed characteristic filters', () => {
    beforeEach(() => {
        shopApiMock.mockReset();
        vi.resetModules();
    });

    function mockBackend(typed: boolean): void {
        shopApiMock.mockImplementation((document: { toString(): string }) => {
            const query = String(document);
            if (query.includes('SearchCapabilities')) {
                return Promise.resolve({
                    searchCapabilities: {
                        sortKeys: ['relevance'],
                        priceRange: false,
                        typedCharacteristicFilters: typed,
                    },
                });
            }
            const kinds = [{ key: 'Length', kind: 'number', count: 2, min: 1, max: 9 }];
            return Promise.resolve({
                search: {
                    totalItems: 0,
                    items: [],
                    facetValues: [],
                    collections: [],
                    characteristicKinds: kinds,
                },
            });
        });
    }

    function productsVariables(): Record<string, unknown> {
        const call = shopApiMock.mock.calls
            .filter(([doc]) => String(doc).includes('CatalogProducts'))
            .at(-1);
        return call?.[1] as Record<string, unknown>;
    }

    const filters = (): FilterState => ({
        facetValueIds: [],
        inStock: false,
        priceMin: null,
        priceMax: null,
        characteristics: [{ key: 'Length', kind: 'number', min: 5, max: null }],
    });

    it('sends characteristicFilters and exposes the kinds when supported', async () => {
        mockBackend(true);
        const { useProductList } = await import('../../composables/useProductList');
        const { load, characteristicKinds } = useProductList({ filters: ref(filters()) });
        await load();
        expect(productsVariables().characteristicFilters).toEqual([
            { key: 'Length', kind: 'number', min: 5, max: null },
        ]);
        expect(characteristicKinds.value.map(k => k.key)).toEqual(['Length']);
    });

    it('sends nothing and shows no controls when the backend lacks the capability', async () => {
        mockBackend(false);
        const { useProductList } = await import('../../composables/useProductList');
        const { load, characteristicKinds } = useProductList({ filters: ref(filters()) });
        await load();
        expect(productsVariables().characteristicFilters).toBeUndefined();
        expect(characteristicKinds.value).toEqual([]);
    });
});
