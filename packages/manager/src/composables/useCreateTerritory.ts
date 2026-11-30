import { computed, onMounted, ref, type ComputedRef, type Ref } from 'vue';
import { useRouter } from 'vue-router';
import { fetchDepartments, type DepartmentOption } from '../api/team';
import { CODE_PATTERN, createTerritory, isIsoDay } from '../api/territories';

export interface CreateTerritoryForm {
    departments: Ref<DepartmentOption[]>;
    name: Ref<string>;
    departmentErpId: Ref<string>;
    channel: Ref<string>;
    assigneeId: Ref<string>;
    validFrom: Ref<string>;
    errors: ComputedRef<Record<'name' | 'department' | 'channel' | 'date', boolean>>;
    submitting: Ref<boolean>;
    submitFailed: Ref<boolean>;
    submit: () => Promise<void>;
}

// Errors show once the person has tried to send; the channel pattern is the server's own code rule.
export function useCreateTerritory(): CreateTerritoryForm {
    const router = useRouter();
    const departments = ref<DepartmentOption[]>([]);
    const name = ref('');
    const departmentErpId = ref('');
    const channel = ref('');
    const assigneeId = ref('');
    const validFrom = ref('');
    const attempted = ref(false);
    const submitting = ref(false);
    const submitFailed = ref(false);

    onMounted(() => {
        fetchDepartments()
            .then(list => {
                departments.value = list;
            })
            .catch(e => console.warn('[territories] could not load the departments:', e));
    });

    const errors = computed(() => ({
        name: attempted.value && name.value.trim() === '',
        department: attempted.value && departmentErpId.value === '',
        channel: attempted.value && !CODE_PATTERN.test(channel.value.trim()),
        date: validFrom.value !== '' && !isIsoDay(validFrom.value),
    }));
    const hasErrors = (): boolean =>
        name.value.trim() === '' ||
        departmentErpId.value === '' ||
        !CODE_PATTERN.test(channel.value.trim()) ||
        (validFrom.value !== '' && !isIsoDay(validFrom.value));

    async function submit(): Promise<void> {
        attempted.value = true;
        submitFailed.value = false;
        if (hasErrors()) return;
        submitting.value = true;
        try {
            const id = await createTerritory({
                name: name.value.trim(),
                departmentErpId: departmentErpId.value,
                channel: channel.value.trim(),
                assigneeAdministratorId: assigneeId.value || undefined,
                validFrom: assigneeId.value && validFrom.value ? validFrom.value : undefined,
            });
            await router.push(`/territories/${id}`);
        } catch (e) {
            console.warn('[territories] could not create the territory:', e);
            submitFailed.value = true;
        } finally {
            submitting.value = false;
        }
    }

    return {
        departments,
        name,
        departmentErpId,
        channel,
        assigneeId,
        validFrom,
        errors,
        submitting,
        submitFailed,
        submit,
    };
}
