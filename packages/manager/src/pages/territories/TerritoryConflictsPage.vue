<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import { fetchPartnerTerritoryConflicts } from '../../api/partnerTerritoryConflicts';
import { usePagedWorklist } from '../../composables/usePagedWorklist';
import TerritoryConflictsTable from '../../components/territories/TerritoryConflictsTable.vue';
import { buildConflictColumns } from '../../components/territories/conflictColumns';
import type { PartnerTerritoryConflictRow } from '../../api/partnerTerritoryConflicts';

const { t } = useI18n();
const authStore = useAuthStore();
const columns = buildConflictColumns();
const list = usePagedWorklist<PartnerTerritoryConflictRow>(
    fetchPartnerTerritoryConflicts,
    'the territory conflicts',
    { columns, urlPrefix: 'tc' },
);

const rows = computed(() =>
    list.items.value.map(item => ({
        id: `${item.partnerId}:${item.channelName}`,
        partnerId: item.partnerId,
        partner: `${item.partnerNumber} · ${item.partnerName}`,
        channel: item.channelName,
        member: item.memberTerritory.name,
        territories: item.territories
            .map(x =>
                t('territoryConflicts.territory', { name: x.name, count: x.counterpartyCount }),
            )
            .join(', '),
    })),
);
</script>

<template>
    <div>
        <div class="conflicts__header">
            <div class="conflicts__breadcrumb">{{ t('territoryConflicts.breadcrumb') }}</div>
            <h1 class="conflicts__title">
                {{ t('territoryConflicts.title') }}
                <GlossaryHint term="territoryConflict" />
            </h1>
            <p class="conflicts__hint">{{ t('territoryConflicts.hint') }}</p>
        </div>
        <TerritoryConflictsTable
            :list="list"
            :columns="columns"
            :rows="rows"
            :storage-key="`territory-conflicts:${authStore.administrator?.id ?? 'anonymous'}`"
        />
    </div>
</template>

<style scoped>
.conflicts__header {
    margin-bottom: 14px;
}

.conflicts__breadcrumb,
.conflicts__hint {
    color: var(--app-text-grey);
    font-size: 13px;
    margin: 0 0 6px;
}

.conflicts__title {
    margin: 0 0 6px;
    font-size: 28px;
    letter-spacing: -0.03em;
}

@media (max-width: 800px) {
    .conflicts__breadcrumb {
        display: none;
    }

    .conflicts__title {
        font-size: 22px;
    }
}
</style>
