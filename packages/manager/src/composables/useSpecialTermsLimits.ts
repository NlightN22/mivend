import { computed, ref, type ComputedRef, type Ref } from 'vue';
import type { SpecialTermsCaps } from 'shared/src/special-terms-caps';
import {
    fetchSpecialTermsLimits,
    saveSpecialTermsLimit,
    type SpecialTermsLimit,
} from '../api/specialTermsLimits';

// A missing row means no cap, as on the server; customer-signed never has a size cap.
export function capsOf(rows: SpecialTermsLimit[]): SpecialTermsCaps {
    const value = (code: string): number | null => rows.find(r => r.code === code)?.value ?? null;
    return {
        percentByLevel: {
            none: value('percent-cap.none'),
            own: value('percent-cap.own'),
            'customer-signed': null,
        },
        maxMonths: value('max-months'),
    };
}

export interface SpecialTermsLimitsState {
    rows: Ref<SpecialTermsLimit[]>;
    caps: ComputedRef<SpecialTermsCaps | null>;
    failed: Ref<boolean>;
    load: () => Promise<void>;
    save: (code: string, value: number) => Promise<void>;
}

// `caps` stays null until the rows are read: the form then asks nothing and the server still judges.
export function useSpecialTermsLimits(): SpecialTermsLimitsState {
    const rows = ref<SpecialTermsLimit[]>([]);
    const loaded = ref(false);
    const failed = ref(false);

    async function load(): Promise<void> {
        try {
            rows.value = await fetchSpecialTermsLimits();
            loaded.value = true;
            failed.value = false;
        } catch (e) {
            console.warn('[special terms] could not load the limits:', e);
            failed.value = true;
        }
    }

    async function save(code: string, value: number): Promise<void> {
        const row = await saveSpecialTermsLimit(code, value);
        rows.value = rows.value.map(r => (r.code === code ? row : r));
    }

    return {
        rows,
        caps: computed(() => (loaded.value ? capsOf(rows.value) : null)),
        failed,
        load,
        save,
    };
}
