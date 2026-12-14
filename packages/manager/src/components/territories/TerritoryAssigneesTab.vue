<script setup lang="ts">
import { computed, toRef } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvButton,
    MvErrorState,
    MvFormField,
    MvInput,
    MvModal,
    MvNotice,
    MvPanel,
    MvSelect,
    MvSkeleton,
    MvStatusBadge,
} from '@mivend/ui-kit';
import { formatDate } from '../../i18n/format';
import { useAppointHolder } from '../../composables/useAppointHolder';
import { useAssigneeCandidates } from '../../composables/useAssigneeCandidates';
import { useTerritoryAssignees } from '../../composables/useTerritoryAssignees';
import AppointHolderModal from './AppointHolderModal.vue';

const props = defineProps<{ territoryId: string; canEdit: boolean }>();
const emit = defineEmits<{ changed: [] }>();
const { t } = useI18n();
const state = useTerritoryAssignees(toRef(props, 'territoryId'), () => emit('changed'));
const appoint = useAppointHolder(async () => {
    await state.reload();
    emit('changed');
});

const rows = computed(() =>
    [...state.items.value]
        .sort((a, b) => b.validFrom.localeCompare(a.validFrom))
        .map(a => ({
            id: a.id,
            position: a.positionName ?? '—',
            holder: a.administratorName || (a.administratorId ? `#${a.administratorId}` : ''),
            vacant: a.vacant,
            validFrom: formatDate(a.validFrom),
            validTo: a.validTo ? formatDate(a.validTo) : t('territories.assignees.open'),
        })),
);
const candidates = useAssigneeCandidates();
const personOptions = computed(() => [
    { value: '', label: t('territories.assignees.pick') },
    ...candidates.value,
]);
const modeOptions = computed(() => [
    { value: 'position', label: t('positions.position') },
    { value: 'person', label: t('positions.holder') },
]);
const vacantNow = computed(() => state.current.value?.vacant === true);

function appointCurrent(): void {
    const current = state.current.value;
    if (current?.positionId) {
        appoint.open({ id: current.positionId, name: current.positionName ?? '' });
    }
}
</script>

<template>
    <MvPanel>
        <MvNotice v-if="vacantNow && state.current.value" variant="warning">
            {{ t('positions.tab.vacantNotice', { name: state.current.value.positionName }) }}
            <MvButton v-if="canEdit" size="sm" variant="secondary" @click="appointCurrent">{{
                t('positions.appoint.save')
            }}</MvButton>
        </MvNotice>
        <div class="territory-assignees__bar">
            <MvButton
                v-if="canEdit && state.current.value?.positionId && !vacantNow"
                variant="secondary"
                @click="state.vacateOpen.value = true"
                >{{ t('positions.tab.vacate') }}</MvButton
            >
            <MvButton v-if="canEdit" @click="state.openChange">{{
                t('positions.tab.change')
            }}</MvButton>
        </div>
        <MvErrorState
            :retry-label="t('common.retry')"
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
                    <th>{{ t('positions.position') }}</th>
                    <th>{{ t('positions.holder') }}</th>
                    <th>{{ t('territories.assignees.columns.validFrom') }}</th>
                    <th>{{ t('territories.assignees.columns.validTo') }}</th>
                </tr>
            </thead>
            <tbody>
                <tr v-for="row in rows" :key="row.id">
                    <td>{{ row.position }}</td>
                    <td>
                        <MvStatusBadge v-if="row.vacant" variant="warning">{{
                            t('positions.vacant')
                        }}</MvStatusBadge>
                        <template v-else>{{ row.holder }}</template>
                    </td>
                    <td>{{ row.validFrom }}</td>
                    <td>{{ row.validTo }}</td>
                </tr>
            </tbody>
        </table>
    </MvPanel>

    <MvModal
        v-if="state.changeOpen.value"
        :title="t('positions.tab.change')"
        :close-label="t('territories.closeDialog')"
        @close="state.changeOpen.value = false"
    >
        <form class="territory-assignees__form" novalidate @submit.prevent="state.submit">
            <MvFormField :label="t('positions.tab.assignBy')">
                <MvSelect v-model="state.mode.value" :options="modeOptions" />
            </MvFormField>
            <MvFormField
                v-if="state.mode.value === 'person'"
                :label="t('territories.assignees.administrator')"
                required
                :error="
                    state.positionMissing.value
                        ? t('territories.assignees.adminRequired')
                        : undefined
                "
            >
                <MvSelect v-model="state.administratorId.value" :options="personOptions" />
            </MvFormField>
            <MvFormField
                v-else
                :label="t('positions.position')"
                required
                :error="state.positionMissing.value ? t('positions.tab.pickRequired') : undefined"
            >
                <MvSelect v-model="state.positionId.value" :options="state.positionOptions.value" />
            </MvFormField>
            <MvFormField
                v-if="state.mode.value === 'position'"
                :label="t('positions.tab.newPosition')"
            >
                <div class="territory-assignees__new">
                    <MvInput
                        v-model="state.newName.value"
                        :placeholder="t('positions.tab.newPositionName')"
                    />
                    <MvButton
                        variant="secondary"
                        native-type="button"
                        :disabled="state.newName.value.trim() === ''"
                        @click="state.createPosition"
                        >{{ t('positions.tab.createPosition') }}</MvButton
                    >
                </div>
            </MvFormField>
            <MvNotice variant="info">{{ t('territories.effective.assigneeToday') }}</MvNotice>
            <MvNotice v-if="state.saveError.value" variant="warning">{{
                t(state.saveError.value)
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

    <MvModal
        v-if="state.vacateOpen.value && state.current.value"
        :title="t('positions.tab.vacateTitle')"
        :close-label="t('territories.closeDialog')"
        @close="state.vacateOpen.value = false"
    >
        <div class="territory-assignees__form">
            <p>{{ t('positions.tab.vacateText', { name: state.current.value.positionName }) }}</p>
            <MvNotice v-if="state.saveError.value" variant="warning">{{
                t(state.saveError.value)
            }}</MvNotice>
            <div class="territory-assignees__actions">
                <MvButton variant="secondary" @click="state.vacateOpen.value = false">{{
                    t('common.cancel')
                }}</MvButton>
                <MvButton :loading="state.saving.value" @click="state.vacate">{{
                    t('positions.tab.vacateConfirm')
                }}</MvButton>
            </div>
        </div>
    </MvModal>
    <AppointHolderModal :state="appoint" />
</template>

<style scoped>
.territory-assignees__bar {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
    margin: 12px 0;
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
}

.territory-assignees__new {
    display: flex;
    gap: 8px;
}

.territory-assignees__actions {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
}
</style>
