import { describe, expect, it } from 'vitest';

import { MAX_EFFECTIVE_PRODUCTS, MAX_PAIRS_PER_TERRITORY } from '../../product/product-limits';
import { classifyDrift, dedupeKey } from '../../product/violation-rules';

const clean = {
    lostProducts: 0,
    gainedProducts: 0,
    freshProducts: 5,
    freshPairs: 50,
    overlaps: [],
};

describe('classifyDrift', () => {
    it('reports nothing when the fresh set matches', () => {
        expect(classifyDrift(1, clean)).toEqual([]);
    });

    it('reports lost products and one overlap per other territory', () => {
        const found = classifyDrift(1, {
            ...clean,
            lostProducts: 3,
            overlaps: [{ otherTerritoryId: 2, counterpartyId: 7, productCount: 4 }],
        });
        expect(found.map(f => [f.type, f.productCount, f.otherTerritoryId])).toEqual([
            ['lost', 3, null],
            ['overlap', 4, 2],
        ]);
    });

    it('reports gained products as their own violation, not above a limit', () => {
        expect(classifyDrift(1, { ...clean, gainedProducts: 2 })).toEqual([
            expect.objectContaining({ type: 'gain', productCount: 2 }),
        ]);
        const over = { ...clean, gainedProducts: 2, freshProducts: MAX_EFFECTIVE_PRODUCTS + 1 };
        expect(classifyDrift(1, over).map(f => f.type)).toEqual(['over_limit']);
    });

    it('over a limit reports the limit and skips the overlaps it could not evaluate', () => {
        const overlaps = [{ otherTerritoryId: 2, counterpartyId: 7, productCount: 4 }];
        for (const over of [
            { freshProducts: MAX_EFFECTIVE_PRODUCTS + 1, freshPairs: 1 },
            { freshProducts: 1, freshPairs: MAX_PAIRS_PER_TERRITORY + 1 },
        ]) {
            const found = classifyDrift(1, { ...clean, ...over, overlaps });
            expect(found.map(f => f.type)).toEqual(['over_limit']);
        }
    });

    it('stays inside the limits at exactly the limit', () => {
        const found = classifyDrift(1, {
            ...clean,
            freshProducts: MAX_EFFECTIVE_PRODUCTS,
            freshPairs: MAX_PAIRS_PER_TERRITORY,
        });
        expect(found).toEqual([]);
    });
});

describe('dedupeKey', () => {
    it('is stable per territory and type, and per other territory for an overlap', () => {
        expect(dedupeKey({ type: 'lost', territoryId: 1, otherTerritoryId: null })).toBe('lost:1');
        expect(dedupeKey({ type: 'over_limit', territoryId: 1, otherTerritoryId: null })).toBe(
            'over_limit:1',
        );
        expect(dedupeKey({ type: 'overlap', territoryId: 1, otherTerritoryId: 2 })).toBe(
            'overlap:1:2',
        );
        expect(dedupeKey({ type: 'overlap', territoryId: 1, otherTerritoryId: 3 })).not.toBe(
            dedupeKey({ type: 'overlap', territoryId: 1, otherTerritoryId: 2 }),
        );
    });
});
