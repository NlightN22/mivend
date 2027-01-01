import { onMounted, ref, watch, type Ref } from 'vue';
import {
    fetchPartnerBlocks,
    fetchPartnerRisk,
    type PartnerBlockList,
    type PartnerRisk,
} from '../api/partnerRisk';

export interface PartnerRiskState {
    risk: Ref<PartnerRisk | null>;
    blocks: Ref<PartnerBlockList | null>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    reload: () => Promise<void>;
}

export function usePartnerRisk(partnerId: Ref<string>): PartnerRiskState {
    const risk = ref<PartnerRisk | null>(null);
    const blocks = ref<PartnerBlockList | null>(null);
    const loading = ref(false);
    const failed = ref(false);
    let latest = 0;

    async function reload(): Promise<void> {
        const mine = ++latest;
        loading.value = true;
        failed.value = false;
        try {
            const [nextRisk, nextBlocks] = await Promise.all([
                fetchPartnerRisk(partnerId.value),
                fetchPartnerBlocks(partnerId.value),
            ]);
            if (mine !== latest) return;
            risk.value = nextRisk;
            blocks.value = nextBlocks;
        } catch (e) {
            if (mine !== latest) return;
            console.warn('[partners] could not load the risk card:', e);
            failed.value = true;
        } finally {
            if (mine === latest) loading.value = false;
        }
    }

    onMounted(reload);
    watch(partnerId, reload);
    return { risk, blocks, loading, failed, reload };
}
