import { ref } from 'vue';
import { AdminApiError } from '../api/client';
import { fetchPartnerCycleProfile, setPartnerCycleProfile } from '../api/cycleWindows';

export function usePartnerCycleProfile(partnerId: string) {
    const months = ref('');
    const tender = ref(false);
    const loaded = ref(false);
    const busy = ref(false);
    const errorCode = ref('');
    async function load(): Promise<void> {
        try {
            const p = await fetchPartnerCycleProfile(partnerId);
            months.value = p.orderCycleMonths ? String(p.orderCycleMonths) : '';
            tender.value = p.tenderDriven;
        } catch (e) {
            console.warn('[cycle-profile] load failed:', e);
        }
        loaded.value = true;
    }
    async function save(): Promise<boolean> {
        busy.value = true;
        errorCode.value = '';
        try {
            await setPartnerCycleProfile({
                partnerId,
                orderCycleMonths: months.value ? Number(months.value) : null,
                tenderDriven: tender.value,
            });
            return true;
        } catch (e) {
            errorCode.value = e instanceof AdminApiError && e.code ? e.code : 'UNKNOWN';
            return false;
        } finally {
            busy.value = false;
        }
    }
    return { months, tender, loaded, busy, errorCode, load, save };
}
