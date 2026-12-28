import { onMounted, ref, type Ref } from 'vue';
import {
    fetchAttentionRules,
    saveAttentionRule,
    type AttentionRule,
} from '../api/exchangeAttentionRules';

export const MAX_ATTENTION_VALUE = 100_000;

export const isValidAttentionValue = (text: string): boolean => {
    const n = Number(text);
    return /^\d+$/.test(text.trim()) && n >= 1 && n <= MAX_ATTENTION_VALUE;
};

export interface AttentionRulesState {
    rules: Ref<AttentionRule[]>;
    drafts: Ref<Record<string, string>>;
    loadFailed: Ref<boolean>;
    saving: Ref<string | null>;
    saved: Ref<string | null>;
    saveError: Ref<string | null>;
    isDirty: (code: string) => boolean;
    isValid: (code: string) => boolean;
    save: (code: string) => Promise<void>;
}

export function useAttentionRules(): AttentionRulesState {
    const rules = ref<AttentionRule[]>([]);
    const drafts = ref<Record<string, string>>({});
    const loadFailed = ref(false);
    const saving = ref<string | null>(null);
    const saved = ref<string | null>(null);
    const saveError = ref<string | null>(null);

    const apply = (list: AttentionRule[]): void => {
        rules.value = list;
        drafts.value = Object.fromEntries(list.map(r => [r.code, String(r.value)]));
    };

    onMounted(async () => {
        try {
            apply(await fetchAttentionRules());
        } catch (e) {
            console.warn('[exchange health] could not load the attention rules:', e);
            loadFailed.value = true;
        }
    });

    const current = (code: string): AttentionRule | undefined =>
        rules.value.find(r => r.code === code);
    const isDirty = (code: string): boolean =>
        drafts.value[code]?.trim() !== String(current(code)?.value);
    const isValid = (code: string): boolean => isValidAttentionValue(drafts.value[code] ?? '');

    async function save(code: string): Promise<void> {
        if (!isValid(code) || !isDirty(code)) return;
        saving.value = code;
        saved.value = null;
        saveError.value = null;
        try {
            const row = await saveAttentionRule(code, Number(drafts.value[code]));
            rules.value = rules.value.map(r => (r.code === code ? row : r));
            drafts.value = { ...drafts.value, [code]: String(row.value) };
            saved.value = code;
        } catch (e) {
            console.warn('[exchange health] could not save the attention rule:', e);
            saveError.value = e instanceof Error ? e.message : String(e);
        } finally {
            saving.value = null;
        }
    }

    return {
        rules,
        drafts,
        loadFailed,
        saving,
        saved,
        saveError,
        isDirty,
        isValid,
        save,
    };
}
