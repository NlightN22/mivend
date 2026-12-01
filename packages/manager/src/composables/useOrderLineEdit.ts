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
        lineDiscounts.value = await fetchLineDiscounts(orderId.value).catch(() => new Map());
    }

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
        busy,
        error,
        lastSplit,
        alreadyWithinStock,
        load,
        apply: run,
        cutToStock,
    };
}
