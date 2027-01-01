<script setup lang="ts">
import { computed, onMounted } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvAdvancedDataTable, MvButton, MvErrorState, MvStatusBadge } from '@mivend/ui-kit';
import { withEntityOptions } from '../../api/entityFilters';
import type { ContractsRegisterState } from '../../composables/useContractsRegister';
import { useCardTabTable } from '../../composables/useCardTabTable';
import { REGISTER_DEFAULT_SORT } from '../../api/contractsRegister';
import { useContractLookups } from '../../composables/useContractLookups';
import TableViewsMenu from '../TableViewsMenu.vue';
import ContractStatusBadge from './ContractStatusBadge.vue';
import { REGISTER_COLUMNS } from './registerColumns';
import { formatDay, formatDecimal } from './contractFormat';
import { contractTypeLabel, loadNonCreditTypes } from './contractTypes';

const props = defineProps<{
    list: ContractsRegisterState;
    administratorId: string;
    viewsKey: string;
    urlPrefix: string;
    canRenew?: boolean;
}>();
const emit = defineEmits<{ renew: [id: string] }>();
const { t } = useI18n();
const lookups = useContractLookups();

const baseColumns = props.canRenew
    ? REGISTER_COLUMNS
    : REGISTER_COLUMNS.filter(c => c.field !== 'actions');
const columns = computed(() => withEntityOptions(baseColumns));
onMounted(loadNonCreditTypes);
const { tableState, captureView, applyView, openedWithLink } = useCardTabTable({
    storageKey: `${props.viewsKey}:${props.administratorId}`,
    columns: baseColumns,
    list: props.list,
    urlPrefix: props.urlPrefix,
    defaultSort: REGISTER_DEFAULT_SORT,
});

const rows = computed(() =>
    props.list.items.value.map(c => ({
        ...c,
        counterparty: c.counterpartyName ?? c.counterpartyId,
        manager: c.managerName ?? c.managerErpId ?? '—',
        organization: lookups.organizationName(c.organizationId),
    })),
);
type Row = (typeof rows.value)[number];

const yesNo = (value: boolean): string => t(value ? 'contracts.card.yes' : 'contracts.card.no');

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
        :search="{ filterKey: 'search', placeholder: t('contracts.register.search') }"
        :conditions="list.conditions.value"
        :default-filters="{ search: '' }"
        :empty-message="t('contracts.register.empty')"
        @update:conditions="list.conditions.value = $event"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
        @clear-filters="clear"
    >
        <template #empty>
            <MvErrorState
                :retry-label="t('contracts.card.retry')"
                v-if="list.failed.value"
                :title="t('contracts.register.failedTitle')"
                :message="t('contracts.register.failedMessage')"
                @retry="list.reload"
            />
            <template v-else>{{
                list.loading.value ? '' : t('contracts.register.noMatch')
            }}</template>
        </template>

        <template #below-toolbar><slot name="below-toolbar" /></template>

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

        <template #cell-contractDate="{ data }">{{
            formatDay((data as Row).contractDate)
        }}</template>

        <template #cell-validFrom="{ data }">{{ formatDay((data as Row).validFrom) }}</template>

        <template #cell-validTo="{ data }">{{ formatDay((data as Row).validTo) }}</template>

        <template #cell-noTerm="{ data }">{{ yesNo((data as Row).validTo === null) }}</template>

        <template #cell-scanPresent="{ data }">
            <a
                v-if="(data as Row).scanDownloadUrl"
                class="mv-cell-link"
                :href="(data as Row).scanDownloadUrl!"
                target="_blank"
                rel="noopener"
                data-testid="register-scan"
                >{{ t('contracts.register.scanOpen') }}</a
            >
            <MvStatusBadge v-else variant="warning">{{ yesNo(false) }}</MvStatusBadge>
        </template>

        <template #cell-scanConfirmed="{ data }">{{ yesNo((data as Row).scanConfirmed) }}</template>

        <template #cell-isActive="{ data }">{{ yesNo((data as Row).isActive) }}</template>

        <template #cell-creditLimit="{ data }">{{
            formatDecimal((data as Row).creditLimit, (data as Row).currency)
        }}</template>

        <template #cell-debtDaysLimit="{ data }">{{ (data as Row).debtDaysLimit ?? '—' }}</template>

        <template #cell-debt="{ data }">{{
            formatDecimal((data as Row).debt, (data as Row).currency)
        }}</template>

        <template #cell-counterparty="{ data }">
            <RouterLink
                class="mv-cell-link"
                :to="`/customers/${(data as Row).counterpartyId}?tab=contracts`"
                target="_blank"
                >{{ (data as Row).counterparty }}</RouterLink
            >
        </template>

        <template #cell-contractType="{ data }">{{
            contractTypeLabel((data as Row).contractType)
        }}</template>

        <template #cell-status="{ data }"
            ><ContractStatusBadge :status="(data as Row).status"
        /></template>

        <template #cell-actions="{ data }">
            <RouterLink
                :to="`/contracts/${(data as Row).id}#contract-forms`"
                class="register-action"
                data-testid="register-print"
            >
                <MvButton size="sm" variant="secondary">{{
                    t('contracts.register.print')
                }}</MvButton>
            </RouterLink>
            <MvButton
                v-if="canRenew && (data as Row).isActive && (data as Row).validTo"
                size="sm"
                data-testid="register-renew"
                @click="emit('renew', (data as Row).id)"
                >{{ t('contracts.expiring.renew') }}</MvButton
            >
        </template>
    </MvAdvancedDataTable>
</template>

<style scoped>
.register-action {
    margin-inline-end: 8px;
}
</style>
