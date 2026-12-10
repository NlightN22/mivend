import { onMounted, ref, watch, type Ref } from 'vue';
import { fetchTaxIdOverlaps, type TaxIdOverlap } from '../api/partnerStructure';

const PAGE = 5;

export interface PartnerTaxIdOverlapsState {
    items: Ref<TaxIdOverlap[]>;
    totalItems: Ref<number>;
    page: Ref<number>;
    pageSize: number;
    failed: Ref<boolean>;
}

export function usePartnerTaxIdOverlaps(): PartnerTaxIdOverlapsState {
    const items = ref<TaxIdOverlap[]>([]);
    const totalItems = ref(0);
    const page = ref(1);
    const failed = ref(false);

    async function reload(): Promise<void> {
        failed.value = false;
        try {
            const result = await fetchTaxIdOverlaps(PAGE, (page.value - 1) * PAGE);
            items.value = result.items;
            totalItems.value = result.totalItems;
        } catch (e) {
            console.warn('[partners] could not load the tax id overlaps:', e);
            failed.value = true;
        }
    }

    watch(page, () => void reload());
    onMounted(reload);

    return { items, totalItems, page, pageSize: PAGE, failed };
}
