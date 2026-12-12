<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { withEntityOptions } from '../../api/entityFilters';
import { fetchSimilarNamePartners } from '../../api/partnerDefects';
import { usePagedWorklist } from '../../composables/usePagedWorklist';
import { formatDate } from '../../i18n/format';
import DefectWorklistTable from './DefectWorklistTable.vue';
import { buildSimilarNameColumns } from './similarNamesColumns';

const props = defineProps<{ administratorId: string }>();
const { t } = useI18n();
const baseColumns = buildSimilarNameColumns();
const columns = computed(() => withEntityOptions(baseColumns));
const list = usePagedWorklist(fetchSimilarNamePartners, 'the partners with similar names', {
    columns: baseColumns,
    urlPrefix: 'sn',
});

const rows = computed(() =>
    list.items.value.map(item => ({
        id: item.id,
        href: `/partners/${item.id}`,
        name: item.name,
        groupKey: item.groupKey,
        groupSize: item.groupSize,
        number: item.number,
        responsible: item.responsibleName || t('partners.defects.similar.noManager'),
        taxIds: item.taxIds.join(', ') || '—',
        counterparties: item.counterpartyCount,
        group: item.groupNames.join(', ') || '—',
        createdAt: formatDate(item.createdAt),
    })),
);
</script>

<template>
    <DefectWorklistTable
        :list="list"
        :columns="columns"
        :rows="rows"
        link-field="name"
        :storage-key="`partner-similar-names-v1:${props.administratorId}`"
        :empty-text="t('partners.defects.similar.empty')"
        :no-match-text="t('partners.defects.noMatch')"
        :failed-title="t('partners.defects.loadFailedTitle')"
        :failed-message="t('partners.defects.loadFailedMessage')"
    />
</template>
