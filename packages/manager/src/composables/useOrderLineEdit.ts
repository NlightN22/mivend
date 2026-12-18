import { tr } from '../utils/lazyLabels';
import { ref, type Ref } from 'vue';
import { fetchLineDiscounts, type LineDiscount } from '../api/orderLineDiscounts';
import {
    fetchOrderLineAvailability,
    splitOrderLinesByStock,
    type OrderLineAvailability,
    type SplitOutcome,
} from '../api/orderLineEdit';
import { OrderLineAvailabilityFieldsFragment } from '../api/generated/graphql';

export type DiscountState = 'pending' | 'ready' | 'failed';

export interface UseOrderLineEdit {
    availability: Ref<Map<string, OrderLineAvailabilityFieldsFragment>>;
    busy: Ref<boolean>;
    error: Ref<string>;
    lastSplit: Ref<
        { orderLineId: string; requested: number; kept: number; shortfall: number }[],
        | { orderLineId: string; requested: number; kept: number; shortfall: number }[]
        | { orderLineId: string; requested: number; kept: number; shortfall: number }[]
    >;
    alreadyWithinStock: Ref<boolean>;
    lineDiscounts: Ref<Map<string, LineDiscount>>;
    loadDiscounts: () => Promise<void>;
    discountState: (lineId: string) => DiscountState;
    load: () => Promise<void>;
    apply: (action: () => Promise<void>) => Promise<boolean>;
    cutToStock: () => Promise<boolean>;
}

export function useOrderLineEdit(orderId: Ref<string>, onChanged: () => void): UseOrderLineEdit {
    const availability = ref<Map<string, OrderLineAvailability>>(new Map());
    const lineDiscounts = ref<Map<string, LineDiscount>>(new Map());
    const busy = ref(false);
    const error = ref('');
    const lastSplit = ref<SplitOutcome[]>([]);
    const alreadyWithinStock = ref(false);
    let loadSeq = 0;
    let discountSeq = 0;
    const discountLoad = ref<DiscountState>('pending');

    async function load(): Promise<void> {
        const seq = (loadSeq += 1);
        try {
            const rows = await fetchOrderLineAvailability(orderId.value);
            if (seq === loadSeq) availability.value = new Map(rows.map(r => [r.orderLineId, r]));
        } catch (e) {
            if (seq === loadSeq)
                error.value =
                    e instanceof Error ? e.message : tr('orderLines.lineEdit.stockFailed');
        }
    }

    // Needs the price adjustment right; without it (or on failure) the column falls back to the line's own prices.
    async function loadDiscounts(): Promise<void> {
        const seq = (discountSeq += 1);
        discountLoad.value = 'pending';
        const rows = await fetchLineDiscounts(orderId.value).catch(() => null);
        if (seq !== discountSeq) return;
        lineDiscounts.value = rows ?? new Map();
        discountLoad.value = rows ? 'ready' : 'failed';
    }

    // A line already known stays usable during a reload.
    const discountState = (lineId: string): DiscountState =>
        lineDiscounts.value.has(lineId) ? 'ready' : discountLoad.value;

    async function run(action: () => Promise<void>): Promise<boolean> {
        busy.value = true;
        error.value = '';
        lastSplit.value = [];
        alreadyWithinStock.value = false;
        try {
            await action();
            onChanged();
            return true;
        } catch (e) {
            error.value = e instanceof Error ? e.message : tr('orderLines.lineEdit.notApplied');
            return false;
        } finally {
            busy.value = false;
        }
    }

    const cutToStock = (): Promise<boolean> =>
        run(async () => {
            lastSplit.value = await splitOrderLinesByStock(orderId.value);
            alreadyWithinStock.value = lastSplit.value.length === 0;
        });

    return {
        availability,
        lineDiscounts,
        loadDiscounts,
        discountState,
        busy,
        error,
        lastSplit,
        alreadyWithinStock,
        load,
        apply: run,
        cutToStock,
    };
}
