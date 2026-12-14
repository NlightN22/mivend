import { computed, onMounted, ref, type ComputedRef, type Ref } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    fetchTerritoryAssignees,
    setTerritoryAssignee,
    type TerritoryAssigneeItem,
} from '../api/territories';
import {
    createStaffPosition,
    fetchStaffPositions,
    setTerritoryPosition,
    vacateStaffPosition,
    type StaffPositionItem,
} from '../api/staffPositions';
import { territoryErrorKey } from './territoryErrors';

export interface TerritoryAssigneesState {
    items: Ref<TerritoryAssigneeItem[]>;
    current: ComputedRef<TerritoryAssigneeItem | null>;
    positionOptions: ComputedRef<Array<{ value: string; label: string }>>;
    loading: Ref<boolean>;
    failed: Ref<boolean>;
    changeOpen: Ref<boolean>;
    mode: Ref<string>;
    positionId: Ref<string>;
    administratorId: Ref<string>;
    newName: Ref<string>;
    positionMissing: Ref<boolean>;
    saving: Ref<boolean>;
    saveError: Ref<string>;
    vacateOpen: Ref<boolean>;
    reload: () => Promise<void>;
    openChange: () => Promise<void>;
    submit: () => Promise<void>;
    createPosition: () => Promise<void>;
    vacate: () => Promise<void>;
}

export function useTerritoryAssignees(
    territoryId: Ref<string>,
    onChanged: () => void,
): TerritoryAssigneesState {
    const { t } = useI18n();
    const items = ref<TerritoryAssigneeItem[]>([]);
    const positions = ref<StaffPositionItem[]>([]);
    const loading = ref(false);
    const failed = ref(false);
    const changeOpen = ref(false);
    const vacateOpen = ref(false);
    const mode = ref('position');
    const positionId = ref('');
    const administratorId = ref('');
    const newName = ref('');
    const positionMissing = ref(false);
    const saving = ref(false);
    const saveError = ref('');

    const today = new Date().toLocaleDateString('en-CA');
    const current = computed(
        () =>
            items.value.find(a => a.validFrom <= today && (!a.validTo || a.validTo > today)) ??
            null,
    );
    const positionOptions = computed(() => [
        { value: '', label: t('positions.tab.pick') },
        ...positions.value.map(p => ({
            value: p.id,
            label: p.vacant
                ? t('positions.tab.optionVacant', { name: p.name })
                : t('positions.tab.optionHeld', { name: p.name, holder: p.holderName ?? '' }),
        })),
    ]);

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

    async function openChange(): Promise<void> {
        saveError.value = '';
        changeOpen.value = true;
        try {
            positions.value = await fetchStaffPositions();
        } catch (e) {
            console.warn('[territories] could not load the positions:', e);
            saveError.value = territoryErrorKey(e, 'territories.assignees.saveFailed');
        }
    }

    async function run(work: () => Promise<void>, fallback: string): Promise<boolean> {
        saveError.value = '';
        saving.value = true;
        try {
            await work();
            return true;
        } catch (e) {
            console.warn('[territories] the position change failed:', e);
            saveError.value = territoryErrorKey(e, fallback);
            return false;
        } finally {
            saving.value = false;
        }
    }

    async function submit(): Promise<void> {
        const byPosition = mode.value === 'position';
        const picked = byPosition ? positionId.value : administratorId.value;
        positionMissing.value = picked === '';
        if (positionMissing.value) return;
        const save = byPosition ? setTerritoryPosition : setTerritoryAssignee;
        const ok = await run(
            () => save(territoryId.value, picked),
            'territories.assignees.saveFailed',
        );
        if (!ok) return;
        changeOpen.value = false;
        positionId.value = '';
        administratorId.value = '';
        await reload();
        onChanged();
    }

    async function createPosition(): Promise<void> {
        const name = newName.value.trim();
        if (!name) return;
        const ok = await run(async () => {
            positionId.value = await createStaffPosition(name);
            positions.value = await fetchStaffPositions();
        }, 'positions.tab.createFailed');
        if (ok) newName.value = '';
    }

    async function vacate(): Promise<void> {
        const position = current.value?.positionId;
        if (!position) return;
        const ok = await run(() => vacateStaffPosition(position), 'positions.tab.vacateFailed');
        if (!ok) return;
        vacateOpen.value = false;
        await reload();
        onChanged();
    }

    return {
        items,
        current,
        positionOptions,
        loading,
        failed,
        changeOpen,
        mode,
        positionId,
        administratorId,
        newName,
        positionMissing,
        saving,
        saveError,
        vacateOpen,
        reload,
        openChange,
        submit,
        createPosition,
        vacate,
    };
}
