<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import {
    MvButton,
    MvDateField,
    MvFormField,
    MvInput,
    MvNotice,
    MvPanel,
    MvSelect,
} from '@mivend/ui-kit';
import { useCreateTerritory } from '../../composables/useCreateTerritory';
import { useAssigneeCandidates } from '../../composables/useAssigneeCandidates';
import { useManagerFilterOptions } from '../../composables/useManagerFilterOptions';

const { t } = useI18n();
const router = useRouter();
const form = useCreateTerritory();
const managers = useManagerFilterOptions();
const candidates = useAssigneeCandidates();

const departmentOptions = computed(() => [
    { value: '', label: t('territories.create.departmentPlaceholder') },
    ...form.departments.value.map(d => ({ value: d.erpId, label: d.name })),
]);
const channelOptions = computed(() => [
    { value: '', label: t('territories.create.channelPlaceholder') },
    ...form.channels.value.map(c => ({ value: c.id, label: c.name })),
]);
const typeOptions = computed(() =>
    (['primary', 'product'] as const).map(value => ({
        value,
        label: t(`territories.type.${value}`),
    })),
);
const assigneeOptions = computed(() => [
    { value: '', label: t('territories.create.noAssignee') },
    ...candidates.value,
]);
const headOptions = computed(() => managers.value.map(o => ({ value: o.value, label: o.label })));
const required = (flag: boolean, key: string): string | undefined =>
    flag ? t(`territories.create.${key}`) : undefined;
</script>

<template>
    <MvPanel>
        <form class="territory-create" novalidate @submit.prevent="form.submit">
            <MvFormField
                :label="t('territories.list.columns.name')"
                required
                :error="required(form.errors.value.name, 'nameRequired')"
            >
                <MvInput v-model="form.name.value" />
            </MvFormField>
            <MvFormField :label="t('territories.list.columns.type')">
                <MvSelect v-model="form.type.value" :options="typeOptions" />
            </MvFormField>
            <MvNotice v-if="form.type.value === 'product'" variant="info">{{
                t('territories.create.productHint')
            }}</MvNotice>
            <MvFormField
                :label="t('territories.list.columns.department')"
                required
                :error="required(form.errors.value.department, 'departmentRequired')"
            >
                <MvSelect v-model="form.departmentErpId.value" :options="departmentOptions" />
            </MvFormField>
            <MvFormField
                :label="t('territories.list.columns.channel')"
                required
                :error="required(form.errors.value.channel, 'channelRequired')"
            >
                <MvSelect v-model="form.channelId.value" :options="channelOptions" />
            </MvFormField>
            <MvFormField :label="t('territories.list.columns.head')">
                <MvSelect v-model="form.headId.value" :options="headOptions" />
            </MvFormField>
            <MvFormField :label="t('territories.list.columns.assignee')">
                <MvSelect v-model="form.assigneeId.value" :options="assigneeOptions" />
            </MvFormField>
            <MvFormField
                v-if="form.assigneeId.value"
                :label="t('territories.create.validFrom')"
                :error="form.errors.value.date ? t('territories.dateInvalid') : undefined"
            >
                <MvDateField v-model="form.validFrom.value" />
            </MvFormField>
            <MvNotice v-if="form.submitFailed.value" variant="warning">{{
                t('territories.create.submitFailed')
            }}</MvNotice>
            <div class="territory-create__actions">
                <MvButton
                    variant="secondary"
                    native-type="button"
                    @click="router.push('/territories')"
                    >{{ t('common.cancel') }}</MvButton
                >
                <MvButton native-type="submit" :loading="form.submitting.value">{{
                    t('territories.create.submit')
                }}</MvButton>
            </div>
        </form>
    </MvPanel>
</template>

<style scoped>
.territory-create {
    display: flex;
    flex-direction: column;
    gap: 16px;
    max-width: 640px;
}

.territory-create__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
