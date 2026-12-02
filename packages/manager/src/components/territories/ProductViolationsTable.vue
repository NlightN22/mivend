<script setup lang="ts">
import { computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvButton,
    MvErrorState,
    MvNotice,
    MvStatusBadge,
    useDataTableState,
} from '@mivend/ui-kit';
import {
    VIOLATION_STATUS_VARIANT,
    violationStatusKey,
    violationTypeKey,
} from '../../api/territoryProductCoverage';
import type { TerritoryProductCoverageState } from '../../composables/useTerritoryProductCoverage';
import { useProductTerritoryOptions } from '../../composables/useProductTerritoryOptions';
import { formatDateTime } from '../../i18n/format';
import { sortFromState, sortToState } from '../../composables/useCardTabTable';
import { useAuthStore } from '../../stores/auth';
import { buildProductViolationColumns } from './productViolationColumns';

const props = defineProps<{ state: TerritoryProductCoverageState; administratorId: string }>();
const c = props.state;
const { t } = useI18n();
const canRecheck = computed(() => useAuthStore().hasPermission('EditTerritories'));

const baseColumns = buildProductViolationColumns();
const defaultSort = { field: 'detectedAt', dir: 'DESC' as const };
const territoryOptions = useProductTerritoryOptions();
const columns = computed(() =>
    baseColumns.map(col =>
        col.field === 'territory' ? { ...col, filterOptions: territoryOptions.value } : col,
    ),
);

const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    `territory-product-violations-v1:${props.administratorId}`,
    {
        columnOrder: baseColumns.map(col => col.field),
        columnWidths: Object.fromEntries(baseColumns.map(col => [col.field, col.width])),
        hiddenColumns: [],
        sort: sortToState(c.sort.value, baseColumns),
        filters: { search: '' },
        pageSize: c.pageSize.value,
    },
    { columns: baseColumns, allowedFilterKeys: [], externallyOwned: { pageSize: true } },
);
tableState.value.sort = sortToState(c.sort.value, baseColumns);

watch(
    () => tableState.value.sort,
    s => {
        c.sort.value = sortFromState(s, baseColumns, defaultSort);
    },
    { deep: true },
);
watch(
    () => tableState.value.pageSize,
    size => {
        c.pageSize.value = size;
    },
);

const rows = computed(() =>
    c.items.value.map(v => ({
        id: v.id,
        type: v.type,
        status: v.status,
        territoryId: v.territoryId,
        territory: v.territoryName,
        otherTerritoryId: v.otherTerritoryId,
        otherTerritory: v.otherTerritoryName,
        counterpartyId: v.counterpartyId,
        counterparty: v.counterpartyName ?? v.counterpartyErpId ?? '',
        productCount: v.productCount,
        detectedAt: v.detectedAt,
    })),
);
type Row = (typeof rows.value)[number];
const typeLabel = (type: string): string =>
    t(`territoryProduct.productCoverage.types.${violationTypeKey(type)}`);
</script>

<template>
    <MvNotice v-if="c.recheckFailed.value" variant="warning">{{
        t('territoryProduct.productCoverage.recheckFailed')
    }}</MvNotice>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="columns"
        :rows="rows"
        :loading="c.loading.value"
        :total-items="c.totalItems.value"
        :page="c.page.value"
        data-key="id"
        :row-height-px="56"
        :header-height-px="65"
        :conditions="c.conditions.value"
        :default-filters="{ search: '' }"
        :empty-message="t('territoryProduct.productCoverage.empty')"
        @update:conditions="c.conditions.value = $event"
        @update:page="c.page.value = $event"
        @reset-page="c.page.value = 1"
        @clear-filters="c.conditions.value = []"
    >
        <template #empty>
            <MvErrorState
                v-if="c.failed.value"
                :title="t('territoryProduct.productCoverage.loadFailedTitle')"
                :message="t('territoryProduct.productCoverage.loadFailedMessage')"
                @retry="c.reload"
            />
            <template v-else>{{
                c.loading.value ? '' : t('territoryProduct.productCoverage.empty')
            }}</template>
        </template>
        <template #cell-type="{ data }">
            <span :title="typeLabel((data as Row).type)">{{ typeLabel((data as Row).type) }}</span>
        </template>
        <template #cell-status="{ data }">
            <MvStatusBadge
                :variant="
                    VIOLATION_STATUS_VARIANT[
                        violationStatusKey((data as Row).status) as 'open' | 'resolved'
                    ] ?? 'neutral'
                "
                >{{
                    t(
                        `territoryProduct.productCoverage.statuses.${violationStatusKey((data as Row).status)}`,
                    )
                }}</MvStatusBadge
            >
        </template>
        <template #cell-territory="{ data }">
            <RouterLink :to="`/territories/${(data as Row).territoryId}`">{{
                (data as Row).territory
            }}</RouterLink>
        </template>
        <template #cell-otherTerritory="{ data }">
            <RouterLink
                v-if="(data as Row).otherTerritoryId"
                :to="`/territories/${(data as Row).otherTerritoryId}`"
                >{{ (data as Row).otherTerritory }}</RouterLink
            >
            <template v-else>—</template>
        </template>
        <template #cell-counterparty="{ data }">
            <RouterLink
                v-if="(data as Row).counterpartyId"
                :to="`/customers/${(data as Row).counterpartyId}`"
                >{{ (data as Row).counterparty }}</RouterLink
            >
            <template v-else>—</template>
        </template>
        <template #cell-detectedAt="{ data }">{{
            formatDateTime((data as Row).detectedAt)
        }}</template>
        <template #cell-actions="{ data }">
            <MvButton
                v-if="canRecheck"
                variant="secondary"
                size="sm"
                :loading="c.rechecking.value === (data as Row).territoryId"
                @click="c.recheck((data as Row).territoryId)"
                >{{ t('territoryProduct.productCoverage.recheck') }}</MvButton
            >
        </template>
    </MvAdvancedDataTable>
</template>
