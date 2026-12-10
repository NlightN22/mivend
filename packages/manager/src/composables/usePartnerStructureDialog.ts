import {
    computed,
    getCurrentInstance,
    onBeforeUnmount,
    onMounted,
    ref,
    watch,
    type ComputedRef,
    type Ref,
} from 'vue';
import { useLatestRequest } from '@mivend/ui-kit/src/composables/useLatestRequest';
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

export const COUNTERPARTY_PAGE = 20;
const SEARCH_DELAY_MS = 300;

export interface PartnerRef {
    id: string;
    name: string;
}

export interface PartnerStructureDialogState {
    step: Ref<'form' | 'confirm'>;
    reason: Ref<string>;
    newName: Ref<string>;
    target: Ref<PartnerRef | null>;
    term: Ref<string>;
    counterparties: Ref<PartnerCounterpartyItem[]>;
    totalMatches: Ref<number>;
    searching: Ref<boolean>;
    selectedIds: ComputedRef<string[]>;
    selected: Ref<PartnerCounterpartyItem[]>;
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

// Move picks one counterparty, split several; both search the partner's counterparties on the server.
export function usePartnerStructureDialog(
    kind: StructureKind,
    partner: PartnerRef,
): PartnerStructureDialogState {
    const step = ref<'form' | 'confirm'>('form');
    const reason = ref('');
    const newName = ref('');
    const target = ref<PartnerRef | null>(null);
    const term = ref('');
    const counterparties = ref<PartnerCounterpartyItem[]>([]);
    const totalMatches = ref(0);
    const selected = ref<PartnerCounterpartyItem[]>([]);
    const selectedIds = computed(() => selected.value.map(c => c.counterpartyId));
    const saving = ref(false);
    const error = ref('');
    const needsCounterparties = kind === 'move' || kind === 'split';
    const needsTarget = kind === 'move' || kind === 'merge';

    const canContinue = computed(
        () =>
            reason.value.trim() !== '' &&
            (!needsCounterparties || selectedIds.value.length > 0) &&
            (!needsTarget || target.value !== null) &&
            (kind !== 'split' || newName.value.trim() !== ''),
    );

    function toggle(id: string): void {
        const has = selectedIds.value.includes(id);
        const item = counterparties.value.find(c => c.counterpartyId === id);
        if (kind === 'move') selected.value = has || !item ? [] : [item];
        else if (has) selected.value = selected.value.filter(c => c.counterpartyId !== id);
        else if (item) selected.value = [...selected.value, item];
    }

    const { loading: searching, run: search } = useLatestRequest(
        (text: string) =>
            fetchPartnerCounterparties(partner.id, COUNTERPARTY_PAGE, 0, text.trim() || undefined),
        result => {
            counterparties.value = result.items;
            totalMatches.value = result.totalItems;
        },
    );
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function load(text: string): Promise<void> {
        try {
            await search(text);
        } catch (e) {
            console.warn('[partners] could not load the counterparties:', e);
            error.value = 'partners.counterparties.loadFailed';
        }
    }

    watch(term, text => {
        clearTimeout(timer);
        timer = setTimeout(() => void load(text), SEARCH_DELAY_MS);
    });
    if (getCurrentInstance()) onBeforeUnmount(() => clearTimeout(timer));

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

    onMounted(() => {
        if (needsCounterparties) void load('');
    });

    return {
        step,
        reason,
        newName,
        target,
        term,
        counterparties,
        totalMatches,
        searching,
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
