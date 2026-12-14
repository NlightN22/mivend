<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvAdvancedDataTable, MvButton, MvErrorState } from '@mivend/ui-kit';
import { withEntityOptions } from '../../api/entityFilters';
import type { ExpiringContractsState } from '../../composables/useExpiringContracts';
import { useCardTabTable } from '../../composables/useCardTabTable';
import { EXPIRING_DEFAULT_SORT } from '../../api/contractsExpiring';
import { useContractLookups } from '../../composables/useContractLookups';
import TableViewsMenu from '../TableViewsMenu.vue';
import ContractStatusBadge from './ContractStatusBadge.vue';
import { EXPIRING_COLUMNS } from './expiringColumns';
import { formatDay } from './contractFormat';
import { contractTypeLabel, loadNonCreditTypes } from './contractTypes';

const props = defineProps<{
    list: ExpiringContractsState;
    administratorId: string;
    viewsKey: string;
    urlPrefix: string;
    canRenew?: boolean;
    selectedIds?: Set<string>;
    selectionLabel?: string;
}>();
const emit = defineEmits<{ renew: [id: string]; 'update:selectedIds': [ids: Set<string>] }>();
const { t } = useI18n();
const lookups = useContractLookups();

const baseColumns = props.canRenew
    ? EXPIRING_COLUMNS
    : EXPIRING_COLUMNS.filter(c => c.field !== 'actions');
const columns = computed(() => withEntityOptions(baseColumns));
onMounted(loadNonCreditTypes);
const { tableState, captureView, applyView, openedWithLink } = useCardTabTable({
    storageKey: `${props.viewsKey}:${props.administratorId}`,
    columns: baseColumns,
    list: props.list,
    urlPrefix: props.urlPrefix,
    defaultSort: EXPIRING_DEFAULT_SORT,
});

const rows = computed(() =>
    props.list.items.value.map(c => ({
        ...c,
        counterparty: c.counterpartyName ?? c.counterpartyId,
        organization: lookups.organizationName(c.organizationId),
    })),
);
type Row = (typeof rows.value)[number];

function clear(): void {
    props.list.search.value = '';
    props.list.conditions.value = [];
}
</script>

<template>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="columns"
        :rows="rows"
        :loading="list.loading.value"
        :total-items="list.totalItems.value"
        :page="list.page.value"
        data-key="id"
        :row-height-px="52"
        :header-height-px="65"
        :search="{ filterKey: 'search', placeholder: t('contracts.expiring.search') }"
        :conditions="list.conditions.value"
        :default-filters="{ search: '' }"
        :empty-message="t('contracts.expiring.empty')"
        :selectable="selectedIds !== undefined"
        :selected-ids="selectedIds"
        :selection-label="selectionLabel"
        @update:conditions="list.conditions.value = $event"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
        @clear-filters="clear"
        @update:selected-ids="emit('update:selectedIds', $event)"
    >
        <template #empty>
            <MvErrorState
                :retry-label="t('contracts.card.retry')"
                v-if="list.failed.value"
                :title="t('contracts.expiring.failedTitle')"
                :message="t('contracts.expiring.failedMessage')"
                @retry="list.reload"
            />
            <template v-else>{{
                list.loading.value ? '' : t('contracts.expiring.noMatch')
            }}</template>
        </template>
        <template #below-toolbar><slot name="below-toolbar" /></template>
        <template #selection-actions><slot name="selection-actions" /></template>
        <template #toolbar-end>
            <TableViewsMenu
                :views-key="viewsKey"
                :owner-key="administratorId"
                :capture="captureView"
                :apply="applyView"
                :skip-restore="() => openedWithLink"
            />
        </template>
        <template #cell-number="{ data }">
            <RouterLink
                class="mv-cell-id mv-cell-link"
                :to="`/contracts/${(data as Row).id}`"
                target="_blank"
                >{{ (data as Row).number }}</RouterLink
            >
        </template>
        <template #cell-validTo="{ data }">{{ formatDay((data as Row).validTo) }}</template>
        <template #cell-counterparty="{ data }">
            <RouterLink
                class="mv-cell-link"
                :to="`/customers/${(data as Row).counterpartyId}?tab=contracts`"
                target="_blank"
                >{{ (data as Row).counterparty }}</RouterLink
            >
        </template>
        <template #cell-name="{ data }">{{ (data as Row).name ?? '—' }}</template>
        <template #cell-contractType="{ data }">{{
            contractTypeLabel((data as Row).contractType)
        }}</template>
        <template #cell-status="{ data }"
            ><ContractStatusBadge :status="(data as Row).status"
        /></template>
        <template #cell-actions="{ data }">
            <MvButton
                size="sm"
                data-testid="expiring-renew"
                @click="emit('renew', (data as Row).id)"
                >{{ t('contracts.expiring.renew') }}</MvButton
            >
        </template>
    </MvAdvancedDataTable>
</template>
