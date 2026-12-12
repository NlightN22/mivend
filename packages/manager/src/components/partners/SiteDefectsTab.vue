<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { addressSourceKey, defectKey, fetchSiteDefects } from '../../api/partnerSites';
import { usePagedWorklist } from '../../composables/usePagedWorklist';
import DefectWorklistTable from './DefectWorklistTable.vue';
import { buildSiteDefectColumns } from './defectColumns';

const props = defineProps<{ administratorId: string }>();
const { t } = useI18n();
const columns = buildSiteDefectColumns();
const list = usePagedWorklist(fetchSiteDefects, 'the site defects', { columns, urlPrefix: 'st' });

const rows = computed(() =>
    list.items.value.map(site => ({
        id: String(site.siteId),
        href: `/customers/${site.counterpartyId}`,
        address: site.address.trim() || t(defectKey('NO_ADDRESS')),
        problem: site.defects.map(d => t(defectKey(d))).join(', '),
        owner: site.counterpartyName,
        group: site.groupName || '—',
        source: t(addressSourceKey(site.addressSource)),
    })),
);
</script>

<template>
    <DefectWorklistTable
        :list="list"
        :columns="columns"
        :rows="rows"
        link-field="owner"
        :storage-key="`site-defects-v2:${props.administratorId}`"
        :empty-text="t('partners.sites.defects.empty')"
        :no-match-text="t('partners.defects.noMatch')"
        :failed-title="t('partners.sites.defects.loadFailedTitle')"
        :failed-message="t('partners.sites.defects.loadFailedMessage')"
    />
</template>
