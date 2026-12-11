import { defineStore } from 'pinia';
import { ref } from 'vue';
import {
    fetchPartnerSyncSettings,
    savePartnerSyncSettings,
    syncErrorKey,
    type PartnerSyncSettings,
} from '../api/partnerSync';

export const usePartnerSyncStore = defineStore('partnerSync', () => {
    const settings = ref<PartnerSyncSettings | null>(null);
    const loading = ref(false);
    const saving = ref(false);
    const loadFailed = ref(false);
    const errorKey = ref<string | null>(null);

    async function load(): Promise<void> {
        loading.value = true;
        try {
            settings.value = await fetchPartnerSyncSettings();
            loadFailed.value = false;
        } catch (e) {
            console.warn('[partner-sync] could not load the settings:', e);
            loadFailed.value = true;
        } finally {
            loading.value = false;
        }
    }

    async function save(
        groupErpId: string | null,
        intervalMinutes: number | null,
    ): Promise<boolean> {
        saving.value = true;
        errorKey.value = null;
        try {
            settings.value = await savePartnerSyncSettings(groupErpId, intervalMinutes);
            return true;
        } catch (e) {
            console.warn('[partner-sync] could not save the settings:', e);
            errorKey.value = syncErrorKey(e);
            return false;
        } finally {
            saving.value = false;
        }
    }

    return { settings, loading, saving, loadFailed, errorKey, load, save };
});
