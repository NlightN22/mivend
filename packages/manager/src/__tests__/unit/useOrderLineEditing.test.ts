import { describe, expect, it, vi } from 'vitest';
import type { OrderDetailLine } from '../../api/orderDetail';
import { UseOrderLineEditing, useOrderLineEditing } from '../../composables/useOrderLineEditing';

vi.mock('../../api/orderLineEdit', () => ({
    changeOrderLineQuantity: vi.fn(),
    removeOrderLine: vi.fn(),
}));
vi.mock('../../api/priceAdjustment', () => ({ requestPriceAdjustment: vi.fn() }));

const line = {
    id: '1',
    quantity: 1,
    unitPriceWithTax: 17000,
    discountedUnitPriceWithTax: 15300,
} as OrderDetailLine;

function build(): UseOrderLineEditing {
    const editing = useOrderLineEditing({
        orderId: () => '5',
        lines: () => [line],
        caps: () => ({ canEditQuantity: true, canEditPrice: true, canRemove: true }),
        apply: async action => {
            await action();
            return true;
        },
        reference: () => 17000,
        referenceState: () => 'ready',
        reloadReference: vi.fn(),
    });
    editing.start('1');
    return editing;
}

describe('useOrderLineEditing price and discount', () => {
    it('starts with the percent measured from the reference price', () => {
        expect(build().discountText.value).toBe('10');
    });

    it('editing the percent recomputes the unit price and the other way round', () => {
        const e = build();
        e.setPercent('30');
        expect(e.edit.draft.value.unitPrice).toBe('119.00');
        e.setPrice('85');
        expect(e.discountText.value).toBe('50');
    });

    it('flags a price below the current one as deepening', () => {
        const e = build();
        e.setPercent('30');
        expect(e.deepening.value).toBe(true);
        e.setPercent('5');
        expect(e.deepening.value).toBe(false);
    });
});
