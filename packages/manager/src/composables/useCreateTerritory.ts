import { computed, onMounted, ref, watch, type ComputedRef, type Ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { fetchDepartments, type DepartmentOption } from '../api/team';
import { fetchSalesChannels, type SalesChannel } from '../api/salesChannels';
import { createTerritory } from '../api/territories';
import { territoryErrorKey } from './territoryErrors';

export interface CreateTerritoryForm {
    departments: Ref<DepartmentOption[]>;
    name: Ref<string>;
    type: Ref<'primary' | 'product'>;
    departmentErpId: Ref<string>;
    channels: Ref<SalesChannel[]>;
    channelId: Ref<string>;
    headId: Ref<string>;
    assigneeId: Ref<string>;
    // Only a holder of AssignTerritoryHead picks the head; everyone else is the head themselves.
    canChooseHead: ComputedRef<boolean>;
    errors: ComputedRef<Record<'name' | 'department' | 'channel' | 'assignee', boolean>>;
    submitting: Ref<boolean>;
    // Translation key of the refusal; empty when there is none.
    submitError: Ref<string>;
    submit: () => Promise<void>;
}

// Errors show once the person has tried to send; only active channels are offered.
export function useCreateTerritory(): CreateTerritoryForm {
    const router = useRouter();
    const departments = ref<DepartmentOption[]>([]);
    const name = ref('');
    const type = ref<'primary' | 'product'>('primary');
    const departmentErpId = ref('');
    const channels = ref<SalesChannel[]>([]);
    const channelId = ref('');
    const auth = useAuthStore();
    const own = auth.administrator;
    const canChooseHead = computed(() => auth.hasPermission('AssignTerritoryHead'));
    const headId = ref(own?.id ?? '');
    const assigneeId = ref(headId.value);
    const assigneeTouched = ref(false);
    // The responsible person starts as the head and follows the head until someone is picked.
    watch(headId, id => {
        if (!assigneeTouched.value) assigneeId.value = id;
    });
    watch(assigneeId, id => {
        if (id !== headId.value) assigneeTouched.value = true;
    });
    const attempted = ref(false);
    const submitting = ref(false);
    const submitError = ref('');

    const loadDepartments = (): Promise<void> =>
        fetchDepartments()
            .then(list => {
                departments.value = list;
            })
            .catch(e => console.warn('[territories] could not load the departments:', e));
    const loadChannels = (): Promise<void> =>
        fetchSalesChannels({ activeOnly: true })
            .then(list => {
                channels.value = list;
            })
            .catch(e => console.warn('[territories] could not load the channels:', e));

    // The own department is only a starting value: any department may be picked.
    async function preselectDepartment(): Promise<void> {
        await loadDepartments();
        const mine = own?.customFields.departmentId;
        if (!departmentErpId.value && departments.value.some(d => d.erpId === mine)) {
            departmentErpId.value = mine ?? '';
        }
    }
    onMounted(() => {
        void preselectDepartment();
        void loadChannels();
    });

    // A refused choice is stale: drop it and offer the current directory.
    async function dropRefused(reason: string): Promise<void> {
        if (reason === 'territories.errors.channelInactive') {
            channelId.value = '';
            await loadChannels();
        } else if (reason === 'territories.errors.unknownDepartment') {
            departmentErpId.value = '';
            await loadDepartments();
        }
    }

    const errors = computed(() => ({
        name: attempted.value && name.value.trim() === '',
        department: attempted.value && departmentErpId.value === '',
        channel: attempted.value && channelId.value === '',
        assignee: attempted.value && assigneeId.value === '',
    }));
    const hasErrors = (): boolean =>
        name.value.trim() === '' ||
        departmentErpId.value === '' ||
        channelId.value === '' ||
        assigneeId.value === '';

    async function submit(): Promise<void> {
        attempted.value = true;
        submitError.value = '';
        if (hasErrors()) return;
        submitting.value = true;
        try {
            const id = await createTerritory({
                name: name.value.trim(),
                type: type.value,
                departmentErpId: departmentErpId.value,
                channelId: channelId.value,
                headAdministratorId: headId.value || undefined,
                assigneeAdministratorId: assigneeId.value,
            });
            await router.push(
                type.value === 'product'
                    ? { path: `/territories/${id}`, query: { tab: 'range' } }
                    : { path: `/territories/${id}`, query: { fill: '1' } },
            );
        } catch (e) {
            console.warn('[territories] could not create the territory:', e);
            submitError.value = territoryErrorKey(e, 'territories.create.submitFailed');
            await dropRefused(submitError.value);
        } finally {
            submitting.value = false;
        }
    }

    return {
        departments,
        name,
        type,
        departmentErpId,
        channels,
        channelId,
        headId,
        assigneeId,
        canChooseHead,
        errors,
        submitting,
        submitError,
        submit,
    };
}
