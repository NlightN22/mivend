<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import { fetchTerritoryVacancies } from '../../api/staffPositions';
import { formatDate } from '../../i18n/format';
import { useAppointHolder } from '../../composables/useAppointHolder';
import { usePagedWorklist } from '../../composables/usePagedWorklist';
import AppointHolderModal from '../../components/territories/AppointHolderModal.vue';
import TerritoryVacanciesTable from '../../components/territories/TerritoryVacanciesTable.vue';
import { buildVacancyColumns } from '../../components/territories/vacancyColumns';

const { t } = useI18n();
const authStore = useAuthStore();
const columns = buildVacancyColumns();
const list = usePagedWorklist(fetchTerritoryVacancies, 'the vacancies', {
    columns,
    urlPrefix: 'vac',
});
const appoint = useAppointHolder(() => list.reload());
const canEdit = computed(() => authStore.hasPermission('EditTerritories'));

const rows = computed(() =>
    list.items.value.map(item => ({
        id: item.positionId,
        position: item.positionName,
        heads: item.headNames.join(', ') || '—',
        since: item.vacantSince ? formatDate(item.vacantSince) : t('positions.vacancies.neverHeld'),
        territories: t('positions.vacancies.territoriesMore', {
            count: item.territoryCount,
            names: item.territoryNames.join(', '),
        }),
    })),
);

function openAppoint(id: string): void {
    const row = rows.value.find(r => r.id === id);
    if (row) appoint.open({ id, name: row.position });
}
</script>

<template>
    <div>
        <div class="vacancies__header">
            <div class="vacancies__breadcrumb">{{ t('positions.vacancies.breadcrumb') }}</div>
            <h1 class="vacancies__title">
                {{ t('positions.vacancies.title') }}
                <GlossaryHint term="vacancy" />
            </h1>
            <p class="vacancies__hint">{{ t('positions.vacancies.hint') }}</p>
        </div>
        <TerritoryVacanciesTable
            :list="list"
            :columns="columns"
            :rows="rows"
            :storage-key="`territory-vacancies:${authStore.administrator?.id ?? 'anonymous'}`"
            :can-edit="canEdit"
            :forbidden="list.failed.value"
            @appoint="openAppoint"
        />
        <AppointHolderModal :state="appoint" />
    </div>
</template>

<style scoped>
.vacancies__header {
    margin-bottom: 14px;
}

.vacancies__breadcrumb,
.vacancies__hint {
    color: var(--app-text-grey);
    font-size: 13px;
    margin: 0 0 6px;
}

.vacancies__title {
    margin: 0 0 6px;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .vacancies__breadcrumb {
        display: none;
    }

    .vacancies__title {
        font-size: 22px;
    }
}
</style>
