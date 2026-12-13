<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { MvNotice } from '@mivend/ui-kit';
import { fetchFrozenPairs, type FrozenPair } from '../../api/salesPlanFrozen';
import { useFrozenList } from '../../composables/useFrozenList';
import { formatDate } from '../../i18n/format';
import SalesPlanFrozenTable from './SalesPlanFrozenTable.vue';
import { buildFrozenPairColumns } from './salesPlanFrozenColumns';

const props = defineProps<{ versionId: string }>();
const { t } = useI18n();
const baseColumns = buildFrozenPairColumns();
const list = useFrozenList({
    urlPrefix: 'fp',
    columns: baseColumns,
    key: () => props.versionId,
    load: request => fetchFrozenPairs(props.versionId, request),
});

const columns = computed(() =>
    baseColumns.map(c =>
        c.field === 'productTerritory'
            ? {
                  ...c,
                  filterOptions: (list.result.value?.productTerritories ?? []).map(p => ({
                      value: p.id,
                      label: p.name,
                  })),
              }
            : c,
    ),
);
const rows = computed(() =>
    (list.result.value?.items ?? []).map((p: FrozenPair) => ({
        id: p.id,
        partner: p.partnerName ?? t('salesPlanFrozen.partners.hidden'),
        partnerId: p.partnerId,
        productName: p.productName ?? p.productErpId,
        productCode: p.productCode ?? '—',
        productTerritory: p.productTerritoryName ?? p.productTerritoryId,
        productTerritoryId: p.productTerritoryId,
        validFrom: formatDate(p.validFrom),
        validTo: p.validTo ? formatDate(p.validTo) : '—',
    })),
);
type Row = (typeof rows.value)[number];
const kind = computed(() => list.result.value?.territoryType ?? null);
</script>

<template>
    <MvNotice v-if="kind" variant="info">{{
        t(`salesPlanFrozen.products.about.${kind}`)
    }}</MvNotice>
    <SalesPlanFrozenTable
        :state="list"
        :columns="columns"
        :rows="rows"
        :total-items="list.result.value?.totalItems ?? 0"
        views-key="sales-plan-frozen-pairs"
        :search-placeholder="t('salesPlanFrozen.products.search')"
        :empty-text="t('salesPlanFrozen.products.empty')"
    >
        <template #cell-partner="{ data }">
            <RouterLink
                v-if="(data as Row).partnerId"
                class="mv-cell-id mv-cell-link"
                :to="`/partners/${(data as Row).partnerId}`"
                >{{ (data as Row).partner }}</RouterLink
            >
            <template v-else>{{ (data as Row).partner }}</template>
        </template>
        <template #cell-productTerritory="{ data }">
            <RouterLink
                class="mv-cell-link"
                :to="`/territories/${(data as Row).productTerritoryId}`"
                >{{ (data as Row).productTerritory }}</RouterLink
            >
        </template>
    </SalesPlanFrozenTable>
</template>
