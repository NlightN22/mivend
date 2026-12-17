<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { fetchTerritoryDefects } from '../../api/territoryDefects';
import { usePagedWorklist } from '../../composables/usePagedWorklist';
import DefectWorklistTable from '../partners/DefectWorklistTable.vue';
import { buildTerritoryDefectColumns } from './territoryDefectColumns';

const props = defineProps<{ administratorId: string }>();
const { t } = useI18n();
const columns = buildTerritoryDefectColumns();
const list = usePagedWorklist(
    fetchTerritoryDefects,
    'the territories without a head or a responsible person',
    {
        columns,
        urlPrefix: 'td',
    },
);

const rows = computed(() =>
    list.items.value.map(item => ({
        id: item.id,
        href: `/territories/${item.id}`,
        name: item.name,
        channel: item.channelName,
        problem: [
            item.headMissing ? t('territories.defects.headMissing') : '',
            item.responsibleMissing ? t('territories.defects.responsibleMissing') : '',
        ]
            .filter(Boolean)
            .join(' · '),
    })),
);
</script>

<template>
    <DefectWorklistTable
        :list="list"
        :columns="columns"
        :rows="rows"
        link-field="name"
        :storage-key="`territory-defects:${props.administratorId}`"
        :empty-text="t('territories.defects.empty')"
        :no-match-text="t('territories.defects.empty')"
        :failed-title="t('territories.defects.loadFailedTitle')"
        :failed-message="t('territories.defects.loadFailedMessage')"
    />
</template>
