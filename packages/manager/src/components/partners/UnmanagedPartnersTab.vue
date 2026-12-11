<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { fetchUnmanagedPartners } from '../../api/partnerDefects';
import { usePagedWorklist } from '../../composables/usePagedWorklist';
import { tr } from '../../utils/lazyLabels';
import DefectWorklistTable from './DefectWorklistTable.vue';

const props = defineProps<{ administratorId: string }>();
const { t } = useI18n();
const list = usePagedWorklist(fetchUnmanagedPartners, 'the partners without a manager');

const col = (field: string): string => tr(`partners.defects.unmanaged.columns.${field}`);
const none = { type: 'none' } as const;
const columns: AdvancedDataTableColumn[] = [
    {
        field: 'name',
        header: col('name'),
        width: 300,
        minWidth: 200,
        priority: 10,
        required: true,
        filterConfig: none,
        mobile: { primary: true },
    },
    {
        field: 'number',
        header: col('number'),
        width: 150,
        minWidth: 110,
        priority: 9,
        filterConfig: none,
    },
    {
        field: 'counterparties',
        header: col('counterparties'),
        width: 150,
        minWidth: 110,
        priority: 8,
        filterConfig: none,
    },
];

const rows = computed(() =>
    list.items.value.map(item => ({
        id: item.id,
        href: `/partners/${item.id}`,
        name: item.name,
        number: item.number,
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
        :storage-key="`partner-unmanaged-v1:${props.administratorId}`"
        :empty-text="t('partners.defects.unmanaged.empty')"
        :failed-title="t('partners.defects.loadFailedTitle')"
        :failed-message="t('partners.defects.loadFailedMessage')"
    />
</template>
