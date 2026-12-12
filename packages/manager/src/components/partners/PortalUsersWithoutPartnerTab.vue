<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { fetchPortalUsersWithoutPartner, portalRoleKey } from '../../api/partnerDefects';
import { usePagedWorklist } from '../../composables/usePagedWorklist';
import DefectWorklistTable from './DefectWorklistTable.vue';
import { buildPortalUserColumns } from './defectColumns';

const props = defineProps<{ administratorId: string }>();
const { t } = useI18n();
const columns = buildPortalUserColumns();
const list = usePagedWorklist(
    fetchPortalUsersWithoutPartner,
    'the portal users without a partner',
    { columns, urlPrefix: 'pu' },
);

const rows = computed(() =>
    list.items.value.map(item => {
        const key = portalRoleKey(item.portalRole);
        return {
            id: String(item.userId),
            href: `/customers/${item.counterpartyId}`,
            counterparty: item.counterpartyName,
            group: item.groupName || '—',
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
        :storage-key="`partner-portal-users-v2:${props.administratorId}`"
        :empty-text="t('partners.defects.portalUsers.empty')"
        :no-match-text="t('partners.defects.noMatch')"
        :failed-title="t('partners.defects.loadFailedTitle')"
        :failed-message="t('partners.defects.loadFailedMessage')"
    />
</template>
