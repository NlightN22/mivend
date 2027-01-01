<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { usePermissionGate } from '../../composables/usePermissionGate';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvButton,
    MvFilterChips,
    MvStatusBadge,
    useDataTableState,
    useLatestRequest,
    useUrlSyncedState,
    type FilterChip,
    MvPermissionButton,
} from '@mivend/ui-kit';
import { RouterLink } from 'vue-router';
import CustomerBrandCommitments from './CustomerBrandCommitments.vue';
import ContractFilesModal from './ContractFilesModal.vue';
import ContractFormModal from '../contracts/ContractFormModal.vue';
import ContractStatusBadge from '../contracts/ContractStatusBadge.vue';
import { formatTerm } from '../contracts/contractFormat';
import { useCustomerContractTerms } from '../../composables/useCustomerContractTerms';
import TableViewsMenu from '../TableViewsMenu.vue';
import { buildContractColumns } from './customerContractsColumns';
import { fetchOverdueBreakdown } from '../../api/overdueBreakdown';
import { formatMoney } from '../../i18n/format';
import type { TableViewState } from '../../composables/tableViewState';
import { useAuthStore } from '../../stores/auth';
import {
    countContractsWithoutScan,
    fetchCounterpartyContracts,
    type ContractRow,
} from '../../api/contractFiles';

const props = defineProps<{ counterpartyId: string }>();
const { t } = useI18n();
const authStore = useAuthStore();
const canManage = authStore.hasPermission('ManageContractFiles');
const canReadCommitments = authStore.hasPermission('ReadCounterparty');
const canReadCredit = authStore.hasPermission('ReadCounterpartyCredit');
const editGate = usePermissionGate('ManageContracts');
const { lookups, terms, settings, creating, loadTerms, startCreate, created } =
    useCustomerContractTerms(() => props.counterpartyId);

const columns = computed(() =>
    buildContractColumns(
        f => t(`customers.contracts.columns.${f}`),
        t('customers.contracts.search'),
    ).filter(c => c.field !== 'overdue' || canReadCredit),
);
const overdueOf = ref(new Map<string, { overdue: number; currency: string }>());
const overdueFailed = ref(false);
async function loadOverdue(): Promise<void> {
    if (!canReadCredit) return;
    overdueFailed.value = false;
    try {
        const b = await fetchOverdueBreakdown(props.counterpartyId);
        overdueOf.value = new Map(
            (b?.contracts ?? []).map(c => [
                c.contractId ?? '',
                { overdue: c.overdue, currency: c.currency },
            ]),
        );
    } catch {
        overdueFailed.value = true;
    }
}
const baseColumns = columns.value;
const { state: tableState } = useDataTableState<{ [key: string]: unknown; name: string }>(
    `customer-contracts-datatable:${authStore.administrator?.id ?? 'anonymous'}`,
    {
        columnOrder: baseColumns.map(c => c.field),
        columnWidths: Object.fromEntries(baseColumns.map(c => [c.field, c.width])),
        hiddenColumns: [],
        sort: [],
        filters: { name: '' },
        pageSize: 20,
    },
    { columns: baseColumns, allowedFilterKeys: [] },
);

const urlDefaults = { search: '', view: '' };
const { fromQuery, toQuery } = useUrlSyncedState(urlDefaults, 'contracts.');
const page = ref(1);
const url = { ...urlDefaults };
fromQuery(url, page);
const view = ref(url.view);
tableState.value.filters.name = url.search;

const rows = ref<ContractRow[]>([]);
const totalItems = ref(0);
const withoutScanCount = ref<number | null>(null);
const selected = ref<ContractRow | null>(null);

const { loading, run: load } = useLatestRequest(
    () =>
        fetchCounterpartyContracts(props.counterpartyId, {
            search: String(tableState.value.filters.name).trim(),
            withoutScan: view.value === 'withoutScan',
            page: page.value,
            pageSize: tableState.value.pageSize,
        }),
    result => {
        rows.value = result.items;
        totalItems.value = result.totalItems;
        if (selected.value) {
            selected.value = result.items.find(r => r.id === selected.value?.id) ?? null;
        }
    },
);

async function loadCount(): Promise<void> {
    withoutScanCount.value = await countContractsWithoutScan(props.counterpartyId);
}

function refresh(): void {
    void load();
    void loadTerms();
    void loadCount();
    void loadOverdue();
}

watch([() => tableState.value.filters.name, view, () => tableState.value.pageSize], () => {
    page.value = 1;
});
watch([() => tableState.value.filters.name, view, page, () => tableState.value.pageSize], () => {
    toQuery({ search: String(tableState.value.filters.name), view: view.value }, page);
    void load();
});
onMounted(refresh);

const chips = computed<FilterChip[]>(() => [
    { key: 'all', label: t('customers.contracts.chips.all') },
    {
        key: 'withoutScan',
        label: t('customers.contracts.chips.withoutScan'),
        variant: 'warning',
        count: withoutScanCount.value ?? undefined,
        countLoading: withoutScanCount.value === null,
        emphasis: true,
    },
]);

function scanOf(row: ContractRow): ContractRow['files'][number] | undefined {
    return row.files.find(f => f.kind === 'scan');
}

function captureView(): TableViewState {
    return {
        filters: {
            search: String(tableState.value.filters.name),
            view: view.value || 'all',
            conditions: [],
        },
        sort: { field: 'name', dir: 'ASC' },
        columnOrder: [...tableState.value.columnOrder],
        hiddenColumns: [...tableState.value.hiddenColumns],
    };
}
function applyView(state: TableViewState): void {
    tableState.value.filters.name = state.filters.search;
    view.value = state.filters.view === 'all' ? '' : state.filters.view;
    tableState.value.columnOrder = [...state.columnOrder];
    tableState.value.hiddenColumns = [...state.hiddenColumns];
}
</script>

<template>
    <div>
        <CustomerBrandCommitments v-if="canReadCommitments" :counterparty-id="counterpartyId" />
        <MvAdvancedDataTable
            v-model:table-state="tableState"
            :columns="columns"
            :rows="rows"
            :loading="loading"
            :total-items="totalItems"
            :page="page"
            data-key="id"
            :row-height-px="49"
            :header-height-px="65"
            :default-filters="{ name: '' }"
            :search="{ filterKey: 'name', placeholder: t('customers.contracts.search') }"
            :empty-message="t('customers.contracts.empty')"
            @update:page="p => (page = p)"
            @reset-page="page = 1"
            @clear-filters="view = ''"
        >
            <template #toolbar-start>
                <MvFilterChips
                    :chips="chips"
                    :active="view || 'all'"
                    @select="view = $event === 'all' ? '' : $event"
                />
            </template>
            <template #toolbar-end>
                <MvPermissionButton
                    :allowed="editGate.allowed.value"
                    :reason="editGate.reason.value"
                    size="sm"
                    data-testid="contract-create"
                    @click="startCreate"
                    >{{ t('contracts.list.create') }}</MvPermissionButton
                >
                <TableViewsMenu
                    views-key="customer-contracts"
                    :owner-key="authStore.administrator?.id ?? 'anonymous'"
                    :capture="captureView"
                    :apply="applyView"
                />
            </template>

            <template #cell-name="{ data }">
                {{ (data as ContractRow).name ?? (data as ContractRow).erpId ?? '—' }}
            </template>
            <template #cell-number="{ data }">
                <RouterLink
                    v-if="terms.get((data as ContractRow).id)"
                    class="mv-cell-id mv-cell-link"
                    :to="`/contracts/${(data as ContractRow).id}`"
                    >{{ terms.get((data as ContractRow).id)?.number }}</RouterLink
                >
                <span v-else>—</span>
            </template>
            <template #cell-term="{ data }">
                {{
                    formatTerm(
                        terms.get((data as ContractRow).id)?.validFrom ?? null,
                        terms.get((data as ContractRow).id)?.validTo ?? null,
                    )
                }}
            </template>
            <template #cell-status="{ data }">
                <ContractStatusBadge
                    v-if="terms.get((data as ContractRow).id)"
                    :status="terms.get((data as ContractRow).id)?.status ?? ''"
                />
                <MvStatusBadge
                    v-else
                    :variant="(data as ContractRow).isActive ? 'success' : 'neutral'"
                >
                    {{
                        t(
                            (data as ContractRow).isActive
                                ? 'customers.contracts.active'
                                : 'customers.contracts.inactive',
                        )
                    }}
                </MvStatusBadge>
            </template>
            <template #cell-scan="{ data }">
                <a
                    v-if="scanOf(data as ContractRow)"
                    :href="scanOf(data as ContractRow)?.downloadUrl"
                    >{{ scanOf(data as ContractRow)?.fileName }}</a
                >
                <MvStatusBadge v-else-if="(data as ContractRow).isActive" variant="warning">
                    {{ t('customers.contracts.noScan') }}
                </MvStatusBadge>
                <span v-else>—</span>
            </template>
            <template #cell-overdue="{ data }">
                <span v-if="overdueFailed" :title="t('overdueBreakdown.failedTitle')">—</span>
                <template v-else-if="overdueOf.get((data as ContractRow).id)">{{
                    formatMoney(
                        overdueOf.get((data as ContractRow).id)?.overdue ?? 0,
                        overdueOf.get((data as ContractRow).id)?.currency ?? '',
                    )
                }}</template>
                <span v-else class="contracts-none">—</span>
            </template>
            <template #cell-files="{ data }">{{ (data as ContractRow).files.length }}</template>
            <template #cell-actions="{ data }">
                <RouterLink
                    v-if="terms.get((data as ContractRow).id)"
                    :to="`/contracts/${(data as ContractRow).id}`"
                    class="contracts-open"
                >
                    <MvButton size="sm" variant="secondary">{{
                        t('contracts.list.open')
                    }}</MvButton>
                </RouterLink>
                <RouterLink
                    v-if="terms.get((data as ContractRow).id)"
                    :to="`/contracts/${(data as ContractRow).id}#contract-forms`"
                    class="contracts-open"
                    data-testid="contract-print"
                >
                    <MvButton size="sm" variant="secondary">{{
                        t('contracts.register.print')
                    }}</MvButton>
                </RouterLink>
                <MvButton size="sm" variant="secondary" @click="selected = data as ContractRow">
                    {{ t(canManage ? 'customers.contracts.manage' : 'customers.contracts.open') }}
                </MvButton>
            </template>
        </MvAdvancedDataTable>

        <ContractFormModal
            v-if="creating && settings"
            :counterparty-id="counterpartyId"
            :siblings="[...terms.values()]"
            :settings="settings"
            :lookups="lookups"
            @close="creating = false"
            @saved="created"
        />
        <ContractFilesModal
            v-if="selected"
            :contract="selected"
            :can-manage="canManage"
            @close="selected = null"
            @changed="refresh"
        />
    </div>
</template>

<style scoped>
.contracts-open {
    margin-inline-end: 8px;
}
</style>
