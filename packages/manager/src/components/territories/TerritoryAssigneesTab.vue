<script setup lang="ts">
import { computed, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvDateField,
    MvErrorState,
    MvFormField,
    MvModal,
    MvNotice,
    MvPanel,
    MvSelect,
    MvSkeleton,
} from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';
import { useAssigneeCandidates } from '../../composables/useAssigneeCandidates';
import { useManagerFilterOptions } from '../../composables/useManagerFilterOptions';
import { useTerritoryAssignees } from '../../composables/useTerritoryAssignees';

const props = defineProps<{ territoryId: string; departmentErpId: string; canEdit: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const state = useTerritoryAssignees(toRef(props, 'territoryId'), () => emit('changed'));
const managers = useManagerFilterOptions();
const candidates = useAssigneeCandidates(toRef(props, 'departmentErpId'));

const nameOf = (id: string): string => managers.value.find(o => o.value === id)?.label ?? id;
const rows = computed(() =>
    [...state.items.value]
        .sort((a, b) => b.validFrom.localeCompare(a.validFrom))
        .map(a => ({
            id: a.id,
            name: nameOf(a.administratorId),
            validFrom: formatDate(a.validFrom),
            validTo: a.validTo ? formatDate(a.validTo) : t('territories.assignees.open'),
        })),
);
const options = computed(() => [
    { value: '', label: t('territories.assignees.pick') },
    ...candidates.value,
]);
</script>

<template>
    <MvPanel>
        <div class="territory-assignees__bar">
            <MvButton v-if="canEdit" @click="state.changeOpen.value = true">{{
                t('territories.assignees.change')
            }}</MvButton>
        </div>
        <MvErrorState
            v-if="state.failed.value"
            :title="t('territories.assignees.loadFailedTitle')"
            :message="t('territories.assignees.loadFailedMessage')"
            @retry="state.reload"
        />
        <MvSkeleton v-else-if="state.loading.value && !rows.length" />
        <p v-else-if="!rows.length" class="territory-assignees__empty">
            {{ t('territories.assignees.empty') }}
        </p>
        <table v-else class="territory-assignees__table">
            <thead>
                <tr>
                    <th>{{ t('territories.assignees.columns.name') }}</th>
                    <th>{{ t('territories.assignees.columns.validFrom') }}</th>
                    <th>{{ t('territories.assignees.columns.validTo') }}</th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="row in rows" :key="row.id">
                    <td>{{ row.name }}</td>
                    <td>{{ row.validFrom }}</td>
                    <td>{{ row.validTo }}</td>
                </tr>
            </tbody>
        </table>
    </MvPanel>

    <MvModal
        v-if="state.changeOpen.value"
        :title="t('territories.assignees.change')"
        :close-label="t('territories.closeDialog')"
        @close="state.changeOpen.value = false"
    >
        <form class="territory-assignees__form" novalidate @submit.prevent="state.submit">
            <MvFormField
                :label="t('territories.assignees.administrator')"
                required
                :error="
                    state.adminMissing.value ? t('territories.assignees.adminRequired') : undefined
                "
            >
                <MvSelect v-model="state.administratorId.value" :options="options" />
            </MvFormField>
            <MvFormField
                :label="t('territories.assignees.validFrom')"
                :error="state.dateInvalid.value ? t('territories.dateInvalid') : undefined"
            >
                <MvDateField v-model="state.validFrom.value" />
            </MvFormField>
            <MvNotice v-if="state.saveFailed.value" variant="warning">{{
                t('territories.assignees.saveFailed')
            }}</MvNotice>
            <div class="territory-assignees__actions">
                <MvButton
                    variant="secondary"
                    native-type="button"
                    @click="state.changeOpen.value = false"
                    >{{ t('common.cancel') }}</MvButton
                >
                <MvButton native-type="submit" :loading="state.saving.value">{{
                    t('territories.assignees.save')
                }}</MvButton>
            </div>
        </form>
    </MvModal>
</template>

<style scoped>
.territory-assignees__bar {
    display: flex;
    justify-content: flex-end;
    margin-bottom: 12px;
}

.territory-assignees__empty {
    margin: 0;
    color: var(--app-text-grey);
}

.territory-assignees__table {
    width: 100%;
    border-collapse: collapse;
}

.territory-assignees__table th,
.territory-assignees__table td {
    text-align: left;
    padding: 10px 8px;
    border-bottom: 1px solid var(--app-nav-border);
}

.territory-assignees__table th {
    color: var(--app-text-grey);
    font-size: 12px;
    font-weight: 500;
}

.territory-assignees__form {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 16px 20px 20px;
}

.territory-assignees__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
