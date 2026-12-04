import { computed, ref, type Ref } from 'vue';
import type { FilterCondition } from '@mivend/ui-kit/src/components/MvFilterBuilder/filterLogic';
import { conditionsToCustomersFilter } from '../api/customersFilter';
import { isIsoDay } from '../api/territories';
import {
    fillTerritoryFromFilters,
    previewTerritoryFill,
    type TerritoryFillPreview,
} from '../api/territoryFill';
import type { TerritoryFillCriteriaInput } from '../api/generated/graphql';
import { AdminApiError } from '../api/client';
import { territoryErrorKey } from './territoryErrors';

export type TerritoryFillOutcome = 'done' | 'more' | 'failed';

// The preview is a snapshot: any change to the conditions drops it, so a confirm always follows a matching preview.
export interface TerritoryFillState {
    conditions: Ref<FilterCondition[]>;
    search: Ref<string>;
    validFrom: Ref<string>;
    preview: Ref<TerritoryFillPreview | null>;
    previewing: Ref<boolean>;
    saving: Ref<boolean>;
    // Translation key of the last refusal, by the request that failed.
    failed: Ref<{ at: 'preview' | 'confirm'; key: string } | null>;
    // How many the next confirm adds, and how many of the previewed set stay for later ones.
    batch: Ref<number>;
    remaining: Ref<number>;
    // Added by the last confirm that left a remainder.
    added: Ref<number | null>;
    dateInvalid: Ref<boolean>;
    reset: () => void;
    runPreview: () => Promise<void>;
    confirm: () => Promise<TerritoryFillOutcome>;
}

export function useTerritoryFill(territoryId: Ref<string>): TerritoryFillState {
    const conditions = ref<FilterCondition[]>([]);
    const search = ref('');
    const validFrom = ref('');
    const preview = ref<TerritoryFillPreview | null>(null);
    const previewing = ref(false);
    const saving = ref(false);
    const failed = ref<{ at: 'preview' | 'confirm'; key: string } | null>(null);
    const batch = computed(() =>
        preview.value ? Math.min(preview.value.addableCount, preview.value.fillCeiling) : 0,
    );
    const remaining = computed(() => (preview.value?.addableCount ?? 0) - batch.value);
    const added = ref<number | null>(null);
    const dateInvalid = ref(false);

    const criteria = (): TerritoryFillCriteriaInput => ({
        search: search.value.trim() || undefined,
        filter: conditionsToCustomersFilter(conditions.value),
    });

    function reset(): void {
        preview.value = null;
        failed.value = null;
        added.value = null;
    }

    async function runPreview(): Promise<void> {
        reset();
        previewing.value = true;
        try {
            preview.value = await previewTerritoryFill(
                territoryId.value,
                criteria(),
                isIsoDay(validFrom.value) ? validFrom.value : undefined,
            );
        } catch (e) {
            console.warn('[territories] could not preview the fill:', e);
            failed.value = {
                at: 'preview',
                key: territoryErrorKey(e, 'territories.fill.previewFailed'),
            };
        } finally {
            previewing.value = false;
        }
    }

    async function confirm(): Promise<TerritoryFillOutcome> {
        dateInvalid.value = validFrom.value !== '' && !isIsoDay(validFrom.value);
        if (!preview.value || dateInvalid.value || saving.value) return 'failed';
        const expected = preview.value.addableCount;
        if (expected === 0) return 'failed';
        saving.value = true;
        failed.value = null;
        try {
            const count = await fillTerritoryFromFilters(
                territoryId.value,
                criteria(),
                expected,
                validFrom.value || undefined,
            );
            if (count >= expected) return 'done';
            await runPreview();
            added.value = count;
            return 'more';
        } catch (e) {
            console.warn('[territories] could not fill the territory:', e);
            // Without a server answer (timeout, gateway error) the fill may still run or be done.
            const fallback =
                e instanceof AdminApiError
                    ? 'territories.fill.confirmFailed'
                    : 'territories.fill.confirmNoAnswer';
            failed.value = { at: 'confirm', key: territoryErrorKey(e, fallback) };
            return 'failed';
        } finally {
            saving.value = false;
        }
    }

    return {
        conditions,
        search,
        validFrom,
        preview,
        previewing,
        saving,
        failed,
        batch,
        remaining,
        added,
        dateInvalid,
        reset,
        runPreview,
        confirm,
    };
}
