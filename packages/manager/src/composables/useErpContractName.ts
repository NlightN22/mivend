import { ref, watch, type Ref } from 'vue';
import { useLatestRequest } from '@mivend/ui-kit';
import { fetchCounterpartyContractTerms } from '../api/contracts';

export function useErpContractName(
    counterpartyId: () => string | null | undefined,
    erpContractId: () => string | null | undefined,
): Ref<string | null> {
    const name = ref<string | null>(null);
    const { run } = useLatestRequest(
        async (id: string, erpId: string) => {
            try {
                const list = await fetchCounterpartyContractTerms(id);
                return list.find(c => c.erpId === erpId)?.name ?? null;
            } catch (e) {
                console.warn('[orders] could not resolve the ERP contract name:', e);
                return null;
            }
        },
        result => {
            name.value = result;
        },
    );
    watch(
        () => [counterpartyId(), erpContractId()] as const,
        ([id, erpId]) => {
            name.value = null;
            if (id && erpId) void run(id, erpId);
        },
        { immediate: true },
    );
    return name;
}
