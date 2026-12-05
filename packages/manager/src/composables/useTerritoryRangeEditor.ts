import { computed, onBeforeUnmount, ref, watch, type ComputedRef, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { rangeApi, type RangeSubject } from '../api/rangeSubject';
import type { DraftProductPage } from '../api/territoryProduct';
import {
    draftFromRule,
    draftIssue,
    draftToInput,
    emptyDraft,
    saveGate,
    serverMessage,
    type RuleDraft,
    type SaveGate,
    type TerritoryRuleItem,
    type RangePreview,
} from '../api/territoryProductRules';
import { replaceDraft } from '../api/territoryRuleModel';
import { isIsoDay } from '../api/territories';

const PREVIEW_DELAY_MS = 600;

export interface TerritoryRangeEditor {
    saved: Ref<TerritoryRuleItem[]>;
    loading: Ref<boolean>;
    loadFailed: Ref<boolean>;
    editing: Ref<boolean>;
    drafts: Ref<RuleDraft[]>;
    validFrom: Ref<string>;
    // The day is dictated by the plan periods and cannot be picked.
    dateFixed: ComputedRef<boolean>;
    dateInvalid: ComputedRef<boolean>;
    // The first day a change may start, where the server sets one.
    earliestDay: Ref<string>;
    preview: Ref<RangePreview | null>;
    previewPending: Ref<boolean>;
    previewFailed: Ref<string>;
    emptyConfirmed: Ref<boolean>;
    clearsRange: ComputedRef<boolean>;
    gate: ComputedRef<SaveGate>;
    saving: Ref<boolean>;
    saveError: Ref<string>;
    loadProducts: (page: {
        search: string;
        skip: number;
        take: number;
    }) => Promise<DraftProductPage>;
    update: (draft: RuleDraft) => void;
    load: () => Promise<void>;
    startEdit: () => Promise<void>;
    cancel: () => void;
    addRule: (exclude: boolean) => void;
    removeRule: (key: string) => void;
    save: () => Promise<boolean>;
}

// The preview reruns a pause after each change and a stale answer never replaces a newer one.
export function useTerritoryRangeEditor(subject: Ref<RangeSubject>): TerritoryRangeEditor {
    const api = (): ReturnType<typeof rangeApi> => rangeApi(subject.value);
    const saved = ref<TerritoryRuleItem[]>([]);
    const loading = ref(true);
    const loadFailed = ref(false);
    const editing = ref(false);
    const drafts = ref<RuleDraft[]>([]);
    const validFrom = ref('');
    const earliestDay = ref('');
    const preview = ref<RangePreview | null>(null);
    const previewPending = ref(false);
    const previewFailed = ref('');
    const emptyConfirmed = ref(false);
    const saving = ref(false);
    const saveError = ref('');
    let timer: ReturnType<typeof setTimeout> | undefined;

    const dateInvalid = computed(
        () =>
            validFrom.value !== '' &&
            (!isIsoDay(validFrom.value) || validFrom.value < earliestDay.value),
    );
    const clearsRange = computed(() => drafts.value.length === 0 && saved.value.length > 0);
    const gate = computed(() =>
        dateInvalid.value
            ? ({ allowed: false, reason: 'issue' } as const)
            : saveGate(
                  drafts.value,
                  validFrom.value,
                  preview.value,
                  previewPending.value,
                  !clearsRange.value || emptyConfirmed.value,
              ),
    );

    const { run: runPreview, cancel: cancelPreview } = useLatestRequest(
        async () => {
            try {
                return {
                    ok: true as const,
                    value: await api().preview(drafts.value.map(draftToInput), validFrom.value),
                };
            } catch (e) {
                return { ok: false as const, message: serverMessage(e) || 'error' };
            }
        },
        result => {
            previewPending.value = false;
            previewFailed.value = result.ok ? '' : result.message;
            preview.value = result.ok ? result.value : null;
        },
    );

    async function load(): Promise<void> {
        loading.value = true;
        try {
            saved.value = await api().fetchRules();
            loadFailed.value = false;
        } catch (e) {
            console.warn('[territories] could not load the rules:', e);
            loadFailed.value = true;
        } finally {
            loading.value = false;
        }
    }

    const dateFixed = computed(() => subject.value.kind === 'territory');

    async function startEdit(): Promise<void> {
        let day = '';
        try {
            day = (await api().nextDate?.()) ?? '';
            earliestDay.value = (await api().earliestDate?.()) ?? '';
        } catch (e) {
            console.warn('[territories] could not date the change:', e);
            saveError.value = serverMessage(e) || 'error';
            return;
        }
        // Rules that end by the day are not part of the set that starts on it.
        drafts.value = saved.value
            .filter(rule => !day || !rule.validTo || rule.validTo > day)
            .map(draftFromRule);
        validFrom.value = day;
        preview.value = null;
        saveError.value = '';
        emptyConfirmed.value = false;
        editing.value = true;
    }

    function cancel(): void {
        clearTimeout(timer);
        cancelPreview();
        previewPending.value = false;
        editing.value = false;
    }

    const signature = computed(() =>
        JSON.stringify([drafts.value.map(draftToInput), validFrom.value]),
    );
    watch(drafts, () => {
        if (editing.value && drafts.value.length > 0) emptyConfirmed.value = false;
    });
    watch(signature, () => {
        if (!editing.value) return;
        clearTimeout(timer);
        previewPending.value = true;
        if (dateInvalid.value || drafts.value.some(d => draftIssue(d, validFrom.value))) {
            cancelPreview();
            preview.value = null;
            previewPending.value = false;
            return;
        }
        timer = setTimeout(() => void runPreview(), PREVIEW_DELAY_MS);
    });
    onBeforeUnmount(() => clearTimeout(timer));

    const loadProducts = (page: { search: string; skip: number; take: number }) =>
        api().products(drafts.value.map(draftToInput), validFrom.value, page);
    const update = (draft: RuleDraft): void => {
        drafts.value = replaceDraft(drafts.value, draft);
    };
    const addRule = (exclude: boolean): void => {
        drafts.value = [...drafts.value, emptyDraft(exclude)];
    };
    const removeRule = (key: string): void => {
        drafts.value = drafts.value.filter(d => d.key !== key);
    };

    async function save(): Promise<boolean> {
        if (!gate.value.allowed) return false;
        saving.value = true;
        saveError.value = '';
        try {
            await api().set(drafts.value.map(draftToInput), validFrom.value);
            editing.value = false;
            await load();
            return true;
        } catch (e) {
            console.warn('[territories] could not save the rules:', e);
            saveError.value = serverMessage(e) || 'error';
            return false;
        } finally {
            saving.value = false;
        }
    }

    return {
        saved,
        loading,
        loadFailed,
        editing,
        drafts,
        validFrom,
        dateFixed,
        dateInvalid,
        earliestDay,
        preview,
        previewPending,
        previewFailed,
        emptyConfirmed,
        clearsRange,
        gate,
        saving,
        saveError,
        loadProducts,
        update,
        load,
        startEdit,
        cancel,
        addRule,
        removeRule,
        save,
    };
}
