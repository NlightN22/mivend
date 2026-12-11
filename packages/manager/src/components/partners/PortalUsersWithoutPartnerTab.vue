<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import type { AdvancedDataTableColumn } from '@mivend/ui-kit';
import { fetchPortalUsersWithoutPartner, portalRoleKey } from '../../api/partnerDefects';
import { usePagedWorklist } from '../../composables/usePagedWorklist';
import { tr } from '../../utils/lazyLabels';
import DefectWorklistTable from './DefectWorklistTable.vue';

const props = defineProps<{ administratorId: string }>();
const { t } = useI18n();
const list = usePagedWorklist(fetchPortalUsersWithoutPartner, 'the portal users without a partner');

const col = (field: string): string => tr(`partners.defects.portalUsers.columns.${field}`);
const none = { type: 'none' } as const;
const columns: AdvancedDataTableColumn[] = [
    {
        field: 'counterparty',
        header: col('counterparty'),
        width: 280,
        minWidth: 200,
        priority: 10,
        required: true,
        filterConfig: none,
        mobile: { primary: true },
    },
    {
        field: 'email',
        header: col('email'),
        width: 260,
        minWidth: 180,
        priority: 9,
        filterConfig: none,
    },
    {
        field: 'name',
        header: col('name'),
        width: 200,
        minWidth: 140,
        priority: 7,
        filterConfig: none,
    },
    {
        field: 'role',
        header: col('role'),
        width: 170,
        minWidth: 130,
        priority: 6,
        filterConfig: none,
    },
];

const rows = computed(() =>
    list.items.value.map(item => {
        const key = portalRoleKey(item.portalRole);
        return {
            id: String(item.userId),
            href: `/customers/${item.counterpartyId}`,
            counterparty: item.counterpartyName,
            email: item.emailAddress,
            name: `${item.firstName} ${item.lastName}`.trim() || '—',
            role: key ? t(key) : (item.portalRole ?? '—'),
        };
    }),
);
</script>

<template>
    <DefectWorklistTable
        :list="list"
        :columns="columns"
        :rows="rows"
        link-field="counterparty"
        :storage-key="`partner-portal-users-v1:${props.administratorId}`"
        :empty-text="t('partners.defects.portalUsers.empty')"
        :failed-title="t('partners.defects.loadFailedTitle')"
        :failed-message="t('partners.defects.loadFailedMessage')"
    />
</template>
