import { describe, expect, it } from 'vitest';

import { productTransferInput } from '../../api/territoryProductTransfers';
import { emptyDraft } from '../../api/territoryProductRules';

describe('productTransferInput', () => {
    const brand = { ...emptyDraft(), manufacturerIds: ['2'] };

    it('is null until a target is chosen and every condition set is complete', () => {
        expect(productTransferInput('1', '', [brand])).toBeNull();
        expect(productTransferInput('1', '3', [])).toBeNull();
        expect(productTransferInput('1', '3', [brand, emptyDraft()])).toBeNull();
    });

    it('sends the filters of the condition sets', () => {
        expect(productTransferInput('1', '3', [brand])).toMatchObject({
            fromTerritoryId: '1',
            toTerritoryId: '3',
            selection: [{ manufacturerIds: ['2'] }],
        });
    });
});
