import { onMounted, ref, type Ref } from 'vue';
import {
    fetchTerritoryAssignees,
    setTerritoryAssignee,
    type TerritoryAssigneeItem,
} from '../api/territories';
import { territoryErrorKey } from './territoryErrors';

export interface TerritoryAssigneesState {
    items: Ref<TerritoryAssigneeItem[]>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    changeOpen: Ref<boolean>;
    administratorId: Ref<string>;
    adminMissing: Ref<boolean>;
    saving: Ref<boolean>;
    saveError: Ref<string>;
    reload: () => Promise<void>;
    submit: () => Promise<void>;
}

export function useTerritoryAssignees(
    territoryId: Ref<string>,
    onChanged: () => void,
): TerritoryAssigneesState {
    const items = ref<TerritoryAssigneeItem[]>([]);
    const loading = ref(false);
    const failed = ref(false);
    const changeOpen = ref(false);
    const administratorId = ref('');
    const adminMissing = ref(false);
    const saving = ref(false);
    const saveError = ref('');

    async function reload(): Promise<void> {
        loading.value = true;
        try {
            items.value = await fetchTerritoryAssignees(territoryId.value);
            failed.value = false;
        } catch (e) {
            console.warn('[territories] could not load the assignees:', e);
            failed.value = true;
        } finally {
            loading.value = false;
        }
    }
    onMounted(() => void reload());

    async function submit(): Promise<void> {
        saveError.value = '';
        adminMissing.value = administratorId.value === '';
        if (adminMissing.value) return;
        saving.value = true;
        try {
            await setTerritoryAssignee(territoryId.value, administratorId.value);
            changeOpen.value = false;
            administratorId.value = '';
            await reload();
            onChanged();
        } catch (e) {
            console.warn('[territories] could not change the assignee:', e);
            saveError.value = territoryErrorKey(e, 'territories.assignees.saveFailed');
        } finally {
            saving.value = false;
        }
    }

    return {
        items,
        loading,
        failed,
        changeOpen,
        administratorId,
        adminMissing,
        saving,
        saveError,
        reload,
        submit,
    };
}
