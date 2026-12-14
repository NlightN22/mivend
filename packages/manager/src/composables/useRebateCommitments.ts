import { ref, shallowRef, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchCounterpartyCommitments } from '../api/rebate';
import { fetchPartnerCounterparties } from '../api/partners';
import { categoriesByIds } from '../api/commitmentCategories';
import { brandsByIds } from '../api/territoryProduct';
import { toCommitmentOption, type CommitmentOption } from '../utils/rebateCommitmentView';

const COUNTERPARTY_TAKE = 20;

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

// Live commitments of the counterparties linked to the partner; the agreement goal links one of them by uuid.
export function useRebateCommitments(partnerId: Ref<string | null>) {
    const options = shallowRef<CommitmentOption[]>([]);
    const failed = ref(false);
    const { loading, run, cancel } = useLatestRequest(
        async (id: string): Promise<CommitmentOption[] | null> => {
            try {
                const page = await fetchPartnerCounterparties(id, COUNTERPARTY_TAKE, 0);
                const groups = await Promise.all(
                    page.items.map(async cp => ({
                        name: cp.name ?? '',
                        items: await fetchCounterpartyCommitments(cp.counterpartyId),
                    })),
                );
                const all = groups.flatMap(g => g.items.map(c => ({ c, name: g.name })));
                const names = {
                    brands: await namesOf(
                        all.flatMap(({ c }) =>
                            c.brandManufacturerId ? [c.brandManufacturerId] : [],
                        ),
                        brandsByIds,
                    ),
                    categories: await namesOf(
                        all.flatMap(({ c }) => (c.productCategoryId ? [c.productCategoryId] : [])),
                        categoriesByIds,
                    ),
                };
                return all.map(({ c, name }) => toCommitmentOption(c, name, names));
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
