import { onMounted, ref, type Ref } from 'vue';
import {
    fetchNotificationTypeSettings,
    setNotificationTypeEnabledFrom,
    type NotificationTypeSetting,
} from '../api/notificationTypes';

export interface NotificationTypeSettings {
    types: Ref<NotificationTypeSetting[]>;
    loading: Ref<boolean>;
    loadFailed: Ref<boolean>;
    saveFailedCode: Ref<string | null>;
    save: (code: string, enabledFrom: string | null) => Promise<void>;
}

export function useNotificationTypeSettings(): NotificationTypeSettings {
    const types = ref<NotificationTypeSetting[]>([]);
    const loading = ref(true);
    const loadFailed = ref(false);
    const saveFailedCode = ref<string | null>(null);

    async function load(): Promise<void> {
        try {
            types.value = await fetchNotificationTypeSettings();
        } catch (e) {
            console.warn('[notification-settings] could not load the types:', e);
            loadFailed.value = true;
        } finally {
            loading.value = false;
        }
    }

    async function save(code: string, enabledFrom: string | null): Promise<void> {
        saveFailedCode.value = null;
        try {
            const updated = await setNotificationTypeEnabledFrom(code, enabledFrom);
            types.value = types.value.map(item => (item.code === code ? updated : item));
        } catch (e) {
            console.warn('[notification-settings] could not save the date:', e);
            saveFailedCode.value = code;
        }
    }

    onMounted(() => void load());
    return { types, loading, loadFailed, saveFailedCode, save };
}
