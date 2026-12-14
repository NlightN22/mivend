<script setup lang="ts">
import { computed, ref, watch } from 'vue';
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
import TerritoryClientCell from './TerritoryClientCell.vue';
import TerritoryRangeGainDialog from './TerritoryRangeGainDialog.vue';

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
    `territory-product-violations-v6:${props.administratorId}`,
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
        counterparty: v.counterpartyName ?? '',
        partner: v.partner,
        productCount: v.productCount,
        detectedAt: v.detectedAt,
    })),
);
type Row = (typeof rows.value)[number];
const gainOf = ref<Row | null>(null);
const isOpenGain = (row: Row): boolean => row.type === 'gain' && row.status === 'open';
function applied(): void {
    gainOf.value = null;
    c.reload();
    void c.reloadCoverage();
}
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
                :retry-label="t('common.retry')"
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
            <RouterLink class="violation-link" :to="`/territories/${(data as Row).territoryId}`">{{
                (data as Row).territory
            }}</RouterLink>
        </template>
        <template #cell-otherTerritory="{ data }">
            <RouterLink
                v-if="(data as Row).otherTerritoryId"
                class="violation-link"
                :to="`/territories/${(data as Row).otherTerritoryId}`"
                >{{ (data as Row).otherTerritory }}</RouterLink
            >
            <template v-else>—</template>
        </template>
        <template #cell-counterparty="{ data }">
            <TerritoryClientCell
                v-if="(data as Row).counterpartyId"
                :partner="(data as Row).partner"
                :counterparty-id="(data as Row).counterpartyId"
                :counterparty-name="(data as Row).counterparty"
            />
            <template v-else>—</template>
        </template>
        <template #cell-detectedAt="{ data }">{{
            formatDateTime((data as Row).detectedAt)
        }}</template>
        <template #cell-actions="{ data }">
            <MvButton v-if="isOpenGain(data as Row)" size="sm" @click="gainOf = data as Row">{{
                t('territoryProduct.gain.review')
            }}</MvButton>
            <MvButton
                v-else-if="canRecheck"
                variant="secondary"
                size="sm"
                :loading="c.rechecking.value === (data as Row).territoryId"
                @click="c.recheck((data as Row).territoryId)"
                >{{ t('territoryProduct.productCoverage.recheck') }}</MvButton
            >
        </template>
    </MvAdvancedDataTable>
    <TerritoryRangeGainDialog
        v-if="gainOf"
        :territory-id="gainOf.territoryId"
        :territory-name="gainOf.territory"
        :can-edit="canRecheck"
        @close="gainOf = null"
        @applied="applied"
    />
</template>

<style scoped>
.violation-link {
    color: var(--el-text-color-primary);
    font-weight: 600;
    text-decoration: none;
}

.violation-link:hover {
    text-decoration: underline;
}
</style>
