import { onMounted, ref, type Ref } from 'vue';
import { fetchDefectCount, type DefectTab } from '../api/partnerDefects';

export type DefectCounts = Record<DefectTab, number | null>;

// One count per allowed tab, each independent: a failed one stays null and the tab shows no number.
export function usePartnerDefectCounts(tabs: readonly DefectTab[]): Ref<DefectCounts> {
    const counts = ref<DefectCounts>({
        unmanaged: null,
        'portal-users': null,
        'tax-id': null,
        'not-ready': null,
        sites: null,
        similar: null,
        hierarchy: null,
        'credit-terms': null,
        contracts: null,
        branchless: null,
    });
    onMounted(() => {
        for (const tab of tabs)
            void fetchDefectCount(tab).then(count => {
                counts.value = { ...counts.value, [tab]: count };
            });
    });
    return counts;
}
