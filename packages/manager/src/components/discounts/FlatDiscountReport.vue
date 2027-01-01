<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvAdvancedDataTable, MvErrorState, useDataTableState } from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { useFlatDiscountReport, FLAT_URL_PREFIX } from '../../composables/useFlatDiscountReport';
import { BLANK_FLAT_DISCOUNT_FILTERS } from '../../api/flatDiscountReport';
import { formatDate } from '../../i18n/format';
import PartnerNameLink from '../partners/PartnerNameLink.vue';
import { buildFlatDiscountColumns } from './flatDiscountColumns';
import { toFlatDiscountRows, type FlatDiscountRow } from './flatDiscountRows';

const props = withDefaults(defineProps<{ urlPrefix?: string }>(), { urlPrefix: '' });

const { t } = useI18n();
const authStore = useAuthStore();
const list = useFlatDiscountReport(props.urlPrefix + FLAT_URL_PREFIX);
const rows = computed(() => toFlatDiscountRows(list.items.value));
const COLUMNS = buildFlatDiscountColumns();
const displayColumns = computed(() => buildFlatDiscountColumns());

const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    `flat-discounts-v1:${authStore.administrator?.id ?? 'anonymous'}`,
    {
        columnOrder: COLUMNS.map(c => c.field),
        columnWidths: Object.fromEntries(COLUMNS.map(c => [c.field, c.width])),
        hiddenColumns: ['customer'],
        sort: [],
        filters: { search: list.filters.value.search },
        pageSize: list.pageSize.value,
    },
    {
        columns: COLUMNS,
        allowedFilterKeys: [],
        externallyOwned: { pageSize: true, filterKeys: ['search'] },
    },
);

const row = (data: unknown): FlatDiscountRow => data as FlatDiscountRow;
const date = (value: string | null): string => (value ? formatDate(value) : '—');
</script>

<template>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="displayColumns"
        :rows="rows"
        :loading="list.loading.value"
        :total-items="list.totalItems.value"
        :page="list.page.value"
        :conditions="list.filters.value.conditions"
        data-key="id"
        show-all-rows
        :row-height-px="52"
        :header-height-px="65"
        :search="{ filterKey: 'search', placeholder: t('discounts.flat.searchPlaceholder') }"
        :default-filters="{ search: BLANK_FLAT_DISCOUNT_FILTERS.search }"
        :empty-message="t('discounts.flat.empty')"
        @update:conditions="list.filters.value = { ...list.filters.value, conditions: $event }"
        @update:page="list.page.value = $event"
        @reset-page="list.page.value = 1"
        @clear-filters="list.filters.value = { ...BLANK_FLAT_DISCOUNT_FILTERS }"
    >
        <template #empty>
            <MvErrorState
                v-if="list.failed.value"
                :retry-label="t('common.retry')"
                :title="t('discounts.flat.loadFailedTitle')"
                :message="t('discounts.list.loadFailedMessage')"
                @retry="list.reload"
            />
            <template v-else>{{ list.loading.value ? '' : t('discounts.flat.empty') }}</template>
        </template>

        <template #cell-name="{ data }">
            <span
                :class="row(data).kind === 'partner' ? 'mv-cell-primary' : 'flat-discounts__line'"
            >
                <PartnerNameLink
                    v-if="row(data).kind === 'partner'"
                    :name="row(data).name"
                    :partner="
                        row(data).partnerId
                            ? { id: row(data).partnerId!, name: row(data).name }
                            : null
                    "
                    @click.stop
                />
                <template v-else>{{ row(data).name }}</template>
            </span>
        </template>
        <template #cell-validFrom="{ data }">{{ date(row(data).validFrom) }}</template>
        <template #cell-lastOrderAt="{ data }">{{ date(row(data).lastOrderAt) }}</template>
    </MvAdvancedDataTable>
</template>

<style scoped>
.flat-discounts__line {
    padding-inline-start: 20px;
}
</style>
