import { computed, onMounted, ref, type ComputedRef, type Ref } from 'vue';
import { useRouter } from 'vue-router';
import { useAuthStore } from '../stores/auth';
import { fetchDepartments, type DepartmentOption } from '../api/team';
import { fetchSalesChannels, type SalesChannel } from '../api/salesChannels';
import { createTerritory, isIsoDay } from '../api/territories';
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
    validFrom: Ref<string>;
    errors: ComputedRef<Record<'name' | 'department' | 'channel' | 'date', boolean>>;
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
    const headId = ref(useAuthStore().administrator?.id ?? '');
    const assigneeId = ref('');
    const validFrom = ref('');
    const attempted = ref(false);
    const submitting = ref(false);
    const submitError = ref('');

    onMounted(() => {
        fetchDepartments()
            .then(list => {
                departments.value = list;
            })
            .catch(e => console.warn('[territories] could not load the departments:', e));
        fetchSalesChannels({ activeOnly: true })
            .then(list => {
                channels.value = list;
            })
            .catch(e => console.warn('[territories] could not load the channels:', e));
    });

    const errors = computed(() => ({
        name: attempted.value && name.value.trim() === '',
        department: attempted.value && departmentErpId.value === '',
        channel: attempted.value && channelId.value === '',
        date: validFrom.value !== '' && !isIsoDay(validFrom.value),
    }));
    const hasErrors = (): boolean =>
        name.value.trim() === '' ||
        departmentErpId.value === '' ||
        channelId.value === '' ||
        (validFrom.value !== '' && !isIsoDay(validFrom.value));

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
                assigneeAdministratorId: assigneeId.value || undefined,
                validFrom: assigneeId.value && validFrom.value ? validFrom.value : undefined,
            });
            await router.push(
                type.value === 'product'
                    ? { path: `/territories/${id}`, query: { tab: 'range' } }
                    : { path: `/territories/${id}`, query: { fill: '1' } },
            );
        } catch (e) {
            console.warn('[territories] could not create the territory:', e);
            submitError.value = territoryErrorKey(e, 'territories.create.submitFailed');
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
        validFrom,
        errors,
        submitting,
        submitError,
        submit,
    };
}
