<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { fetchReportingGaps } from '../../api/partnerDefects';
import { usePagedWorklist } from '../../composables/usePagedWorklist';
import DefectWorklistTable from './DefectWorklistTable.vue';
import { buildHierarchyGapColumns } from './hierarchyGapColumns';

const props = defineProps<{ administratorId: string }>();
const { t } = useI18n();
const columns = buildHierarchyGapColumns();
const list = usePagedWorklist(fetchReportingGaps, 'the gaps in the reporting hierarchy', {
    columns,
    urlPrefix: 'hg',
});

const rows = computed(() =>
    list.items.value.map(item => ({
        id: item.erpId,
        name: item.name || item.erpId,
        erpId: item.erpId,
        state: t(`partners.defects.hierarchy.state.${item.isDeleted ? 'deleted' : 'inactive'}`),
        subordinates: item.subordinateCount,
        nextHead: item.nextHead
            ? item.nextHead.name || item.nextHead.erpId
            : t('partners.defects.hierarchy.noHead'),
    })),
);
</script>

<template>
    <DefectWorklistTable
        :list="list"
        :columns="columns"
        :rows="rows"
        :storage-key="`partner-hierarchy-gaps-v1:${props.administratorId}`"
        :empty-text="t('partners.defects.hierarchy.empty')"
        :no-match-text="t('partners.defects.noMatch')"
        :failed-title="t('partners.defects.loadFailedTitle')"
        :failed-message="t('partners.defects.loadFailedMessage')"
    />
</template>
