import { beforeEach, describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';

const fetchLineDiscounts = vi.hoisted(() => vi.fn());
vi.mock('../../api/orderLineDiscounts', () => ({ fetchLineDiscounts }));
vi.mock('../../api/orderLineEdit', () => ({
    changeOrderLineQuantity: vi.fn(),
    removeOrderLine: vi.fn(),
}));
vi.mock('../../api/priceAdjustment', () => ({ requestPriceAdjustment: vi.fn() }));

import type { OrderDetailLine } from '../../api/orderDetail';
import { useOrderLineEdit } from '../../composables/useOrderLineEdit';
import { useOrderLineEditing } from '../../composables/useOrderLineEditing';
import { referencePrice } from '../../utils/lineValueModel';

// Base 200.00, effective 150.00 (25%); the line's own price 180.00 would read 16.67%.
const line = {
    id: '1',
    quantity: 1,
    unitPriceWithTax: 18000,
    discountedUnitPriceWithTax: 15000,
} as OrderDetailLine;
const loaded = new Map([['1', { percent: 25, referencePrice: 20000, unitPrice: 15000 }]]);

function build() {
    const edit = useOrderLineEdit(ref('5'), vi.fn());
    const editing = useOrderLineEditing({
        orderId: () => '5',
        lines: () => [line],
        caps: () => ({ canEditQuantity: true, canEditPrice: true, canRemove: true }),
        apply: edit.apply,
        reference: l =>
            referencePrice(
                l.discountedUnitPriceWithTax,
                edit.lineDiscounts.value.get(l.id) ?? null,
                l.unitPriceWithTax,
            ),
        referenceState: l => edit.discountState(l.id),
        reloadReference: () => void edit.loadDiscounts(),
    });
    return { edit, editing };
}

function deferred() {
    let resolve!: (value: typeof loaded) => void;
    const promise = new Promise<typeof loaded>(r => (resolve = r));
    fetchLineDiscounts.mockReturnValueOnce(promise);
    return resolve;
}

describe('order line editor while line discounts load', () => {
    beforeEach(() => vi.resetAllMocks());

    it('shows no percent and ignores percent input until the base arrives', async () => {
        const resolve = deferred();
        const { edit, editing } = build();
        const load = edit.loadDiscounts();
        editing.start('1');
        expect(editing.discountState.value).toBe('pending');
        expect(editing.discountText.value).toBe('');
        editing.setPercent('30');
        expect(editing.edit.draft.value.unitPrice).toBe('150.00');
        resolve(loaded);
        await load;
        expect(editing.discountText.value).toBe('25');
        editing.setPercent('30');
        expect(editing.edit.draft.value.unitPrice).toBe('140.00');
    });

    it('keeps a price typed before the base arrived and measures its percent', async () => {
        const resolve = deferred();
        const { edit, editing } = build();
        const load = edit.loadDiscounts();
        editing.start('1');
        editing.setPrice('100');
        resolve(loaded);
        await load;
        expect(editing.edit.draft.value.unitPrice).toBe('100');
        expect(editing.discountText.value).toBe('50');
    });

    it('keeps a typed percent and re-prices it when the base changes', async () => {
        fetchLineDiscounts.mockResolvedValueOnce(loaded);
        const { edit, editing } = build();
        await edit.loadDiscounts();
        editing.start('1');
        editing.setPercent('30');
        fetchLineDiscounts.mockResolvedValueOnce(
            new Map([['1', { percent: 50, referencePrice: 30000, unitPrice: 15000 }]]),
        );
        await edit.loadDiscounts();
        await nextTick();
        expect(editing.discountText.value).toBe('30');
        expect(editing.edit.draft.value.unitPrice).toBe('210.00');
    });

    it('marks a failed load, offers no percent and retries on the next edit', async () => {
        fetchLineDiscounts.mockRejectedValueOnce(new Error('down'));
        const { edit, editing } = build();
        await edit.loadDiscounts();
        fetchLineDiscounts.mockRejectedValueOnce(new Error('down'));
        editing.start('1');
        await vi.waitFor(() => expect(editing.discountState.value).toBe('failed'));
        expect(editing.discountText.value).toBe('');
        editing.setPercent('30');
        expect(editing.edit.draft.value.unitPrice).toBe('150.00');
        expect(fetchLineDiscounts).toHaveBeenCalledTimes(2);
    });
});
