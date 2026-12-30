import { ref, watch, type Ref } from 'vue';
import { fetchCounterpartyContracts } from '../api/contractFiles';
import type { ContractView } from '../api/contracts';

// True when an active customer contract has no signed scan; a read failure shows no flag.
export function useContractScanFlag(contract: () => ContractView | null): Ref<boolean> {
    const missing = ref(false);
    watch(
        contract,
        async c => {
            missing.value = false;
            if (!c || !c.isActive || !c.isCustomerContract) return;
            try {
                const page = await fetchCounterpartyContracts(c.counterpartyId, {
                    search: c.number,
                    page: 1,
                    pageSize: 5,
                });
                const row = page.items.find(r => r.id === c.id);
                missing.value = row !== undefined && !row.hasScan;
            } catch (e) {
                console.warn('[contract] could not read the scan state:', e);
            }
        },
        { immediate: true },
    );
    return missing;
}
