<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { fetchUnmanagedPartners } from '../../api/partnerDefects';
import { usePagedWorklist } from '../../composables/usePagedWorklist';
import DefectWorklistTable from './DefectWorklistTable.vue';
import { buildUnmanagedColumns } from './defectColumns';

const props = defineProps<{ administratorId: string }>();
const { t } = useI18n();
const columns = buildUnmanagedColumns();
const list = usePagedWorklist(fetchUnmanagedPartners, 'the partners without a manager', {
    columns,
    urlPrefix: 'um',
});

const rows = computed(() =>
    list.items.value.map(item => ({
        id: item.id,
        href: `/partners/${item.id}`,
        name: item.name,
        number: item.number,
        group: item.groupNames.join(', ') || '—',
        erpManagers: item.erpManagers.join(', ') || t('partners.defects.unmanaged.noErpManagers'),
        counterparties: item.counterpartyCount,
    })),
);
</script>

<template>
    <DefectWorklistTable
        :list="list"
        :columns="columns"
        :rows="rows"
        link-field="name"
        :storage-key="`partner-unmanaged-v2:${props.administratorId}`"
        :empty-text="t('partners.defects.unmanaged.empty')"
        :no-match-text="t('partners.defects.noMatch')"
        :failed-title="t('partners.defects.loadFailedTitle')"
        :failed-message="t('partners.defects.loadFailedMessage')"
    />
</template>
