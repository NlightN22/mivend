import { computed, onMounted, ref, type ComputedRef, type Ref } from 'vue';
import {
    fetchPartnerCounterparties,
    partnerErrorKey,
    type PartnerCounterpartyItem,
} from '../api/partners';
import {
    mergePartners,
    movePartnerCounterparty,
    resolvePartnerReview,
    splitPartner,
    type StructureKind,
} from '../api/partnerStructure';

export const COUNTERPARTY_CEILING = 100;

export interface PartnerRef {
    id: string;
    name: string;
}

export interface PartnerStructureDialogState {
    step: Ref<'form' | 'confirm'>;
    reason: Ref<string>;
    newName: Ref<string>;
    target: Ref<PartnerRef | null>;
    counterparties: Ref<PartnerCounterpartyItem[]>;
    selectedIds: Ref<string[]>;
    selected: ComputedRef<PartnerCounterpartyItem[]>;
    needsCounterparties: boolean;
    needsTarget: boolean;
    canContinue: ComputedRef<boolean>;
    saving: Ref<boolean>;
    error: Ref<string>;
    toggle: (id: string) => void;
    toConfirm: () => void;
    back: () => void;
    submit: () => Promise<boolean>;
}

// Move picks one counterparty, split several; both read the partner's first counterparties only.
export function usePartnerStructureDialog(
    kind: StructureKind,
    partner: PartnerRef,
): PartnerStructureDialogState {
    const step = ref<'form' | 'confirm'>('form');
    const reason = ref('');
    const newName = ref('');
    const target = ref<PartnerRef | null>(null);
    const counterparties = ref<PartnerCounterpartyItem[]>([]);
    const selectedIds = ref<string[]>([]);
    const saving = ref(false);
    const error = ref('');
    const needsCounterparties = kind === 'move' || kind === 'split';
    const needsTarget = kind === 'move' || kind === 'merge';

    const selected = computed(() =>
        counterparties.value.filter(c => selectedIds.value.includes(c.counterpartyId)),
    );
    const canContinue = computed(
        () =>
            reason.value.trim() !== '' &&
            (!needsCounterparties || selectedIds.value.length > 0) &&
            (!needsTarget || target.value !== null) &&
            (kind !== 'split' || newName.value.trim() !== ''),
    );

    function toggle(id: string): void {
        const has = selectedIds.value.includes(id);
        if (kind === 'move') selectedIds.value = has ? [] : [id];
        else
            selectedIds.value = has
                ? selectedIds.value.filter(x => x !== id)
                : [...selectedIds.value, id];
    }

    async function load(): Promise<void> {
        if (!needsCounterparties) return;
        try {
            counterparties.value = (
                await fetchPartnerCounterparties(partner.id, COUNTERPARTY_CEILING, 0)
            ).items;
        } catch (e) {
            console.warn('[partners] could not load the counterparties:', e);
            error.value = 'partners.counterparties.loadFailed';
        }
    }

    async function run(): Promise<void> {
        const why = reason.value.trim();
        if (kind === 'move')
            await movePartnerCounterparty(selectedIds.value[0], target.value!.id, why);
        else if (kind === 'split')
            await splitPartner(partner.id, selectedIds.value, newName.value.trim(), why);
        else if (kind === 'merge') await mergePartners(partner.id, target.value!.id, why);
        else await resolvePartnerReview(partner.id, why);
    }

    async function submit(): Promise<boolean> {
        saving.value = true;
        error.value = '';
        try {
            await run();
            return true;
        } catch (e) {
            console.warn('[partners] the structure operation failed:', e);
            error.value = partnerErrorKey(e, 'partners.structure.failed');
            step.value = 'form';
            return false;
        } finally {
            saving.value = false;
        }
    }

    onMounted(load);

    return {
        step,
        reason,
        newName,
        target,
        counterparties,
        selectedIds,
        selected,
        needsCounterparties,
        needsTarget,
        canContinue,
        saving,
        error,
        toggle,
        toConfirm: () => {
            if (canContinue.value) step.value = 'confirm';
        },
        back: () => {
            step.value = 'form';
        },
        submit,
    };
}
