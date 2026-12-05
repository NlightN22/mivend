import { ref, shallowRef, type Ref } from 'vue';
import {
    applyRangeGain,
    canApplyRangeGain,
    fetchRangeGain,
    type RangeGain,
} from '../api/territoryRangeGain';
import { serverMessage } from '../api/territoryProductRules';
import { territoryErrorKey } from './territoryErrors';
import { useDraftProductList, type DraftProductList } from './useDraftProductList';

export interface RangeGainState {
    list: DraftProductList;
    gain: Ref<RangeGain | null>;
    saving: Ref<boolean>;
    // A translation key of a known refusal, else the server's own message.
    failure: Ref<{ key: string; message: string } | null>;
    canApply: () => boolean;
    apply: () => Promise<boolean>;
}

const FALLBACK = 'territoryProduct.gain.applyFailed';

export function useRangeGain(territoryId: string): RangeGainState {
    const gain = shallowRef<RangeGain | null>(null);
    const saving = ref(false);
    const failure = ref<{ key: string; message: string } | null>(null);
    // The set of the first load is the one confirmed: a change seen while paging is refused, never taken silently.
    let seen: RangeGain | null = null;
    const load = async (page: {
        search: string;
        skip: number;
        take: number;
    }): Promise<RangeGain> => {
        const next = await fetchRangeGain(territoryId, page);
        gain.value = next;
        seen ??= next;
        return next;
    };
    const list = useDraftProductList(load);

    async function apply(): Promise<boolean> {
        const current = gain.value;
        if (!current || !seen || saving.value) return false;
        saving.value = true;
        failure.value = null;
        try {
            await applyRangeGain(territoryId, seen);
            return true;
        } catch (e) {
            console.warn('[territories] could not apply the range gain:', e);
            const key = territoryErrorKey(e, FALLBACK);
            failure.value = { key, message: key === FALLBACK ? serverMessage(e) : '' };
            // The day or the set may have moved: the dialog shows the current ones before a retry.
            seen = null;
            await load({ search: list.search.value.trim(), skip: 0, take: 20 }).catch(
                () => undefined,
            );
            list.page.value = 1;
            return false;
        } finally {
            saving.value = false;
        }
    }

    return { list, gain, saving, failure, canApply: () => canApplyRangeGain(gain.value), apply };
}
