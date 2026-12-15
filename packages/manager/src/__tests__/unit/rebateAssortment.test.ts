import { describe, expect, it } from 'vitest';

import { assortmentFormFrom, assortmentToInput } from '../../utils/rebateAssortment';
import { draftToInput, emptyDraft } from '../../utils/rebateDraft';

const filled = () => ({
    ...emptyDraft(),
    metric: 'assortment',
    steps: [{ threshold: '500', rate: '2,5' }],
    goalAmount: '1000',
    assortment: {
        target: '1',
        items: [{ kind: 'brand', entityId: '7', erpId: null, name: 'Brand' }],
    },
});

describe('assortment form', () => {
    it('sends one step from zero, no money goal, and the picked entity', () => {
        const input = draftToInput(filled(), 'p', 'RUB');
        expect(input?.scale).toEqual([{ threshold: 0, ratePercent: 2.5 }]);
        expect(input?.goalAmount).toBeNull();
        expect(input?.goalPartnerCommitmentUuid).toBeNull();
        expect(input?.assortment).toEqual({ target: 1, items: [{ kind: 'brand', entityId: '7' }] });
    });

    it('sends no assortment with a turnover scale', () => {
        const input = draftToInput({ ...filled(), metric: 'turnover' }, 'p', 'RUB');
        expect(input?.assortment).toBeNull();
    });

    it('keeps a stored item by its ERP id', () => {
        const form = assortmentFormFrom({
            target: 1,
            items: [{ kind: 'product', erpId: 'p-1', name: 'Item' }],
        });
        expect(assortmentToInput(form).items).toEqual([{ kind: 'product', erpId: 'p-1' }]);
    });
});
