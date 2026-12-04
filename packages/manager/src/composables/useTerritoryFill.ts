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
import { ApiNetworkError } from '../api/client';
import { territoryErrorKey } from './territoryErrors';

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
    overCeiling: Ref<boolean>;
    dateInvalid: Ref<boolean>;
    reset: () => void;
    runPreview: () => Promise<void>;
    confirm: () => Promise<boolean>;
}

export function useTerritoryFill(territoryId: Ref<string>): TerritoryFillState {
    const conditions = ref<FilterCondition[]>([]);
    const search = ref('');
    const validFrom = ref('');
    const preview = ref<TerritoryFillPreview | null>(null);
    const previewing = ref(false);
    const saving = ref(false);
    const failed = ref<{ at: 'preview' | 'confirm'; key: string } | null>(null);
    const overCeiling = computed(
        () => !!preview.value && preview.value.addableCount > preview.value.fillCeiling,
    );
    const dateInvalid = ref(false);

    const criteria = (): TerritoryFillCriteriaInput => ({
        search: search.value.trim() || undefined,
        filter: conditionsToCustomersFilter(conditions.value),
    });

    function reset(): void {
        preview.value = null;
        failed.value = null;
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

    async function confirm(): Promise<boolean> {
        dateInvalid.value = validFrom.value !== '' && !isIsoDay(validFrom.value);
        if (!preview.value || dateInvalid.value || overCeiling.value) return false;
        if (preview.value.addableCount === 0) return false;
        saving.value = true;
        failed.value = null;
        try {
            await fillTerritoryFromFilters(
                territoryId.value,
                criteria(),
                preview.value.addableCount,
                validFrom.value || undefined,
            );
            return true;
        } catch (e) {
            console.warn('[territories] could not fill the territory:', e);
            // No answer: the fill may still be running or done, so the text must not claim either.
            const fallback =
                e instanceof ApiNetworkError
                    ? 'territories.fill.confirmNoAnswer'
                    : 'territories.fill.confirmFailed';
            failed.value = { at: 'confirm', key: territoryErrorKey(e, fallback) };
            return false;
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
        overCeiling,
        dateInvalid,
        reset,
        runPreview,
        confirm,
    };
}
