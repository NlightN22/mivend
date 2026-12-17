<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useRouter } from 'vue-router';
import { MvButton, MvFormField, MvInput, MvNotice, MvPanel, MvSelect } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { useCreateTerritory } from '../../composables/useCreateTerritory';
import { useAssigneeCandidates } from '../../composables/useAssigneeCandidates';
import { useHeadCandidates } from '../../composables/useHeadCandidates';

const { t } = useI18n();
const router = useRouter();
const auth = useAuthStore();
const form = useCreateTerritory();
const heads = useHeadCandidates();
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
const headLabel = computed(
    () => heads.value.find(h => h.value === form.headId.value)?.label ?? auth.fullName,
);
// The author is the starting head even when the candidate list does not carry them.
const headOptions = computed(() =>
    heads.value.some(h => h.value === form.headId.value) || form.headId.value === ''
        ? heads.value
        : [{ value: form.headId.value, label: headLabel.value }, ...heads.value],
);
// The head is the starting responsible person, so the head is always offered even when not a candidate.
const assigneeOptions = computed(() => {
    const head = form.headId.value;
    const hasHead = head === '' || candidates.value.some(c => c.value === head);
    return hasHead
        ? candidates.value
        : [{ value: head, label: headLabel.value }, ...candidates.value];
});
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
            <MvFormField :label="t('territories.list.columns.head')" required>
                <MvSelect
                    v-if="form.canChooseHead.value"
                    v-model="form.headId.value"
                    :options="headOptions"
                    data-testid="territory-head-select"
                />
                <template v-else>
                    <MvInput
                        :model-value="auth.fullName"
                        disabled
                        data-testid="territory-head-readonly"
                    />
                    <p class="territory-create__hint">{{ t('territories.create.headIsAuthor') }}</p>
                </template>
            </MvFormField>
            <MvFormField
                :label="t('territories.list.columns.assignee')"
                required
                :error="required(form.errors.value.assignee, 'assigneeRequired')"
            >
                <MvSelect v-model="form.assigneeId.value" :options="assigneeOptions" />
            </MvFormField>
            <MvNotice v-if="form.assigneeId.value" variant="info">{{
                t('territories.effective.assigneeToday')
            }}</MvNotice>
            <MvNotice v-if="form.submitError.value" variant="warning">{{
                t(form.submitError.value)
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
.territory-create__hint {
    margin: 4px 0 0;
    font-size: 13px;
    color: var(--app-text-grey);
}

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
