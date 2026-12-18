import { computed, ComputedRef, Ref, ref, watch } from 'vue';
import type { OrderDetailLine } from '../api/orderDetail';
import { percentFromPrice, priceFromPercent } from '../utils/lineValueModel';
import { UseLineRowEdit, useLineRowEdit } from './useLineRowEdit';
import type { DiscountState } from './useOrderLineEdit';

export interface OrderLineEditingDeps {
    orderId: () => string;
    lines: () => OrderDetailLine[];
    caps: () => { canEditQuantity: boolean; canEditPrice: boolean; canRemove: boolean };
    apply: (action: () => Promise<void>) => Promise<boolean>;
    reference: (line: OrderDetailLine) => number;
    referenceState: (line: OrderDetailLine) => DiscountState;
    reloadReference: () => void;
}

// One row is edited at a time; the kit's editingId says which, this holds the draft of that row.
export interface UseOrderLineEditing {
    editingId: Ref<string | null>;
    savingId: ComputedRef<string | null>;
    errors: ComputedRef<Record<string, string>>;
    edit: UseLineRowEdit;
    lastId: Ref<string | null>;
    discountText: ComputedRef<string>;
    discountState: ComputedRef<DiscountState>;
    deepening: ComputedRef<boolean>;
    setPrice: (value: string) => void;
    setPercent: (value: string) => void;
    start: (id: string) => void;
    commit: () => Promise<void>;
    cancel: () => void;
}

export function useOrderLineEditing(deps: OrderLineEditingDeps): UseOrderLineEditing {
    const editingId = ref<string | null>(null);
    const lastId = ref<string | null>(null);
    const edit = useLineRowEdit({
        orderId: deps.orderId,
        lineId: () => editingId.value ?? '',
        original: () => {
            const line = deps.lines().find(l => l.id === editingId.value);
            return {
                quantity: line?.quantity ?? 0,
                unitPriceMinor: line?.discountedUnitPriceWithTax ?? 0,
            };
        },
        caps: deps.caps,
        apply: deps.apply,
    });
    // The percent as typed; null while it follows the price.
    const typedPercent = ref<string | null>(null);
    const currentLine = (): OrderDetailLine | undefined =>
        deps.lines().find(l => l.id === editingId.value);
    const referenceMinor = (): number => {
        const line = currentLine();
        return line ? deps.reference(line) : 0;
    };
    const discountState = computed<DiscountState>(() => {
        const line = currentLine();
        return line ? deps.referenceState(line) : 'pending';
    });
    // No percent without a confirmed base: the line's own price would give a wrong one.
    const discountText = computed(() => {
        if (typedPercent.value !== null) return typedPercent.value;
        if (discountState.value !== 'ready') return '';
        return percentFromPrice(referenceMinor(), edit.draft.value.unitPrice) ?? '';
    });
    watch(referenceMinor, reference => {
        if (typedPercent.value === null || discountState.value !== 'ready') return;
        const price = priceFromPercent(reference, typedPercent.value);
        if (price !== null) edit.draft.value.unitPrice = price;
    });
    const deepening = computed(
        () =>
            Math.round(Number(edit.draft.value.unitPrice) * 100) <
            (currentLine()?.discountedUnitPriceWithTax ?? 0),
    );

    function setPrice(value: string): void {
        edit.draft.value.unitPrice = value;
        typedPercent.value = null;
    }

    function setPercent(value: string): void {
        if (discountState.value !== 'ready') return;
        typedPercent.value = value;
        const price = priceFromPercent(referenceMinor(), value);
        if (price !== null) edit.draft.value.unitPrice = price;
    }

    const savingId = computed(() => (edit.state.value === 'saving' ? editingId.value : null));
    const errors = computed<Record<string, string>>(() =>
        editingId.value && edit.error.value ? { [editingId.value]: edit.error.value } : {},
    );

    function start(id: string): void {
        if (edit.state.value === 'saving') return;
        editingId.value = id;
        lastId.value = id;
        edit.start();
        typedPercent.value = null;
        if (discountState.value === 'failed') deps.reloadReference();
    }

    async function commit(): Promise<void> {
        await edit.commit();
        if (edit.state.value === 'idle') editingId.value = null;
    }

    function cancel(): void {
        edit.cancel();
        if (edit.state.value === 'idle') editingId.value = null;
    }

    return {
        editingId,
        savingId,
        errors,
        edit,
        lastId,
        discountText,
        discountState,
        deepening,
        setPrice,
        setPercent,
        start,
        commit,
        cancel,
    };
}
