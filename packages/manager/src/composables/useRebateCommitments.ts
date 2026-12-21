import { ref, shallowRef, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchPartnerCommitmentList } from '../api/partnerCommitmentTree';
import { categoriesByIds } from '../api/commitmentCategories';
import { brandsByIds } from '../api/territoryProduct';
import {
    isGoalCommitment,
    toCommitmentOption,
    type CommitmentOption,
} from '../utils/rebateCommitmentView';

const namesOf = async (
    ids: string[],
    lookup: (ids: string[]) => Promise<Array<{ id: string; label: string }>>,
): Promise<Map<string, string>> => {
    if (ids.length === 0) return new Map();
    try {
        return new Map((await lookup(ids)).map(o => [o.id, o.label]));
    } catch (e) {
        console.warn('[commercial-terms] could not resolve commitment names:', e);
        return new Map();
    }
};

// Commitments of the partner in effect, in money or kilograms; the agreement goal links one of them by uuid.
export function useRebateCommitments(partnerId: Ref<string | null>) {
    const options = shallowRef<CommitmentOption[]>([]);
    const failed = ref(false);
    const { loading, run, cancel } = useLatestRequest(
        async (id: string): Promise<CommitmentOption[] | null> => {
            try {
                const all = (await fetchPartnerCommitmentList(id)).filter(isGoalCommitment);
                const names = {
                    brands: await namesOf(
                        all.flatMap(c => (c.brandManufacturerId ? [c.brandManufacturerId] : [])),
                        brandsByIds,
                    ),
                    categories: await namesOf(
                        all.flatMap(c => (c.productCategoryId ? [c.productCategoryId] : [])),
                        categoriesByIds,
                    ),
                };
                return all.map(c => toCommitmentOption(c, names));
            } catch (e) {
                console.warn('[commercial-terms] could not load the commitments:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            options.value = result ?? [];
        },
    );
    watch(
        partnerId,
        id => {
            if (id) void run(id);
            else {
                cancel();
                failed.value = false;
                options.value = [];
            }
        },
        { immediate: true },
    );
    return { options, loading, failed };
}
