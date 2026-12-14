import { onMounted, ref, shallowRef, watch, type Ref, type ShallowRef } from 'vue';
import { useLatestRequest, useUrlState } from '@mivend/ui-kit';
import { fetchPolicyVersions, type PolicyVersion } from '../api/commercialPolicies';
import type { PolicyKind } from '../utils/commercialPolicyForm';

export interface CommercialPolicyList {
    items: ShallowRef<PolicyVersion[]>;
    totalItems: Ref<number>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    filters: { q: string; status: string; size: string; sort: string; dir: string };
    page: Ref<number>;
    reload: () => void;
}

// Search, status chip, sort and page live in the URL; everything is filtered on the server.
export function useCommercialPolicies(kind: PolicyKind): CommercialPolicyList {
    const { filters, page } = useUrlState(
        { q: '', status: 'all', size: '20', sort: '', dir: 'ASC' },
        { typingKeys: ['q'] },
    );
    const items = shallowRef<PolicyVersion[]>([]);
    const totalItems = ref(0);
    const failed = ref(false);

    const { loading, run } = useLatestRequest(
        async () => {
            try {
                return await fetchPolicyVersions({
                    kind,
                    search: filters.q,
                    status: filters.status,
                    page: page.value,
                    pageSize: Number(filters.size) || 20,
                    sortField: filters.sort,
                    sortDir: filters.dir,
                });
            } catch (e) {
                console.warn('[commercial-policies] could not load the list:', e);
                return null;
            }
        },
        result => {
            failed.value = result === null;
            items.value = result?.items ?? [];
            totalItems.value = result?.totalItems ?? 0;
        },
    );
    const reload = (): void => void run();
    watch(
        () => [filters.q, filters.status, filters.size, filters.sort, filters.dir, page.value],
        reload,
    );
    onMounted(reload);

    return { items, totalItems, loading, failed, filters, page, reload };
}
