<script setup lang="ts">
import { computed, watch } from 'vue';
import { usePermissionGate } from '../../composables/usePermissionGate';
import { useI18n } from 'vue-i18n';
import { useRoute } from 'vue-router';
import {
    MvStatusBadge,
    MvAdvancedDataTable,
    type AdvancedDataTableColumn,
    MvDateTimeCell,
    MvErrorState,
    useDataTableState,
    formatDocumentNumber,
    MvPermissionButton,
} from '@mivend/ui-kit';
import {
    BLANK_DISCOUNTS_FILTERS,
    restoreDiscountsFilters,
    type DiscountsListFilters,
    type DiscountsSort,
} from '../../api/discountsList';
import { withEntityOptions } from '../../api/entityFilters';
import { useDiscountsColumnOptions } from '../../composables/useDiscountsColumnOptions';
import { DISCOUNTS_URL_DEFAULTS } from '../../composables/discountsListUrl';
import { sortFromState, sortToState } from './discountsSort';
import type { TableViewState } from '../../composables/tableViewState';
import TableViewsMenu from '../TableViewsMenu.vue';
import { useCounterpartyPartners } from '../../composables/useCounterpartyPartners';
import PartnerCell from '../partners/PartnerCell.vue';
import PartnerNameLinks from '../partners/PartnerNameLinks.vue';
import {
    buildDiscountsColumns,
    DISCOUNTS_HIDDEN_BY_DEFAULT,
    SPECIAL_TERMS_HIDDEN_BY_DEFAULT,
} from './discountsColumns';
import type { DiscountRow } from './discountsRows';
import { formatDate } from '../../i18n/format';

const requestGate = usePermissionGate('RequestDiscountGrantApproval');
const props = defineProps<{
    rows: DiscountRow[];
    loading: boolean;
    failed: boolean;
    totalItems: number;
    page: number;
    pageSize: number;
    filters: DiscountsListFilters;
    sort: DiscountsSort;
    administratorId: string;
    nested?: boolean;
    urlPrefix?: string;
    // The special terms register is this list led by the card fields, its number opening the detail page.
    variant?: 'discounts' | 'special-terms';
}>();
const special = props.variant === 'special-terms';

// Nested under a customer, the customer column is redundant; the scope column marks shared discounts.
const { t } = useI18n();
const visibleColumns = (): AdvancedDataTableColumn[] =>
    buildDiscountsColumns().filter(c => c.field !== (props.nested ? 'customer' : 'scope'));
const COLUMNS = visibleColumns();

const partners = useCounterpartyPartners(() => props.rows.flatMap(r => r.counterpartyIds));

const emit = defineEmits<{
    'update:filters': [filters: DiscountsListFilters];
    'update:sort': [sort: DiscountsSort];
    'update:page': [page: number];
    'update:page-size': [size: number];
    'clear-filters': [];
    retry: [];
    new: [];
    renew: [row: DiscountRow];
}>();

const { priceTypeOptions, groupOptions } = useDiscountsColumnOptions();
const resolvedColumns = computed<AdvancedDataTableColumn[]>(() =>
    withEntityOptions(visibleColumns()).map(c => {
        if (c.field === 'priceType') return { ...c, filterOptions: priceTypeOptions.value };
        if (c.field === 'productGroup') return { ...c, filterOptions: groupOptions.value };
        return c;
    }),
);

const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    `${special ? 'special-terms' : 'discounts'}-list-v1:${props.nested ? 'nested:' : ''}${props.administratorId}`,
    {
        columnOrder: COLUMNS.map(c => c.field),
        columnWidths: Object.fromEntries(COLUMNS.map(c => [c.field, c.width])),
        hiddenColumns: [
            ...(special ? SPECIAL_TERMS_HIDDEN_BY_DEFAULT : DISCOUNTS_HIDDEN_BY_DEFAULT),
        ],
        sort: sortToState(props.sort, COLUMNS),
        filters: { search: props.filters.search },
        pageSize: props.pageSize,
    },
    {
        columns: COLUMNS,
        allowedFilterKeys: [],
        // Search and page size come from the URL, never from a previous session.
        externallyOwned: { pageSize: true, filterKeys: ['search'] },
    },
);

tableState.value.sort = sortToState(props.sort, COLUMNS);

// The chips own `view`; the table never emits it, the parent merges it back in.
watch(
    () => tableState.value.filters.search,
    search => {
        if (search !== props.filters.search) emit('update:filters', { ...props.filters, search });
    },
);
function onConditions(conditions: DiscountsListFilters['conditions']): void {
    emit('update:filters', { ...props.filters, conditions });
}
watch(
    () => tableState.value.sort,
    s => emit('update:sort', sortFromState(s, COLUMNS)),
    { deep: true },
);
watch(
    () => tableState.value.pageSize,
    size => emit('update:page-size', size),
);
watch(
    () => props.pageSize,
    size => {
        tableState.value.pageSize = size;
    },
);
watch(
    () => props.filters.search,
    search => {
        if (search !== tableState.value.filters.search) tableState.value.filters.search = search;
    },
);

const openedWithLink = Object.keys(DISCOUNTS_URL_DEFAULTS).some(
    k => (props.urlPrefix ?? '') + k in useRoute().query,
);

function captureView(): TableViewState {
    return {
        filters: {
            search: props.filters.search,
            view: props.filters.view,
            conditions: props.filters.conditions,
        },
        sort: { ...props.sort },
        columnOrder: [...tableState.value.columnOrder],
        hiddenColumns: [...tableState.value.hiddenColumns],
    };
}

function applyView(state: TableViewState): void {
    const fields = COLUMNS.map(c => c.field);
    const order = state.columnOrder.filter(f => fields.includes(f));
    tableState.value.columnOrder = [...order, ...fields.filter(f => !order.includes(f))];
    tableState.value.hiddenColumns = state.hiddenColumns.filter(
        f => fields.includes(f) && !COLUMNS.find(c => c.field === f)?.required,
    );
    const sort = sortToState(
        { field: state.sort.field as DiscountsSort['field'], dir: state.sort.dir },
        COLUMNS,
    );
    tableState.value.sort = sort;
    emit('update:sort', sortFromState(sort, COLUMNS));
    emit('update:filters', restoreDiscountsFilters(state.filters));
}

const dateLabel = (value: string | null): string => (value ? formatDate(value) : '—');
</script>

<template>
    <MvAdvancedDataTable
        v-model:table-state="tableState"
        :columns="resolvedColumns"
        :rows="rows"
        :loading="loading"
        :total-items="totalItems"
        :page="page"
        data-key="id"
        :row-height-px="64"
        :header-height-px="65"
        :search="{ filterKey: 'search', placeholder: t('discounts.list.searchPlaceholder') }"
        :conditions="filters.conditions"
        :default-filters="{ search: BLANK_DISCOUNTS_FILTERS.search }"
        :empty-message="t('discounts.list.empty')"
        @update:conditions="onConditions"
        @update:page="emit('update:page', $event)"
        @reset-page="emit('update:page', 1)"
        @clear-filters="emit('clear-filters')"
    >
        <template #empty>
            <MvErrorState
                :retry-label="t('common.retry')"
                v-if="failed"
                :title="t('discounts.list.loadFailedTitle')"
                :message="t('discounts.list.loadFailedMessage')"
                @retry="emit('retry')"
            />
            <template v-else>{{ loading ? '' : t('discounts.list.empty') }}</template>
        </template>

        <template #toolbar-start>
            <slot name="view-chips" />
        </template>

        <template #toolbar-end>
            <MvPermissionButton
                v-if="special || nested"
                :allowed="requestGate.allowed.value"
                :reason="requestGate.reason.value"
                size="sm"
                @click="emit('new')"
                >{{ t('discounts.list.newSpecialTerms') }}</MvPermissionButton
            >
            <TableViewsMenu
                :views-key="special ? 'special-terms' : 'discounts'"
                :owner-key="administratorId"
                :capture="captureView"
                :apply="applyView"
                :skip-restore="() => openedWithLink"
            />
        </template>

        <template #cell-number="{ data }">
            <RouterLink
                v-if="special"
                class="mv-cell-id"
                :to="`/commercial-terms/special-terms/${(data as DiscountRow).id}`"
                data-testid="special-terms-link"
                >{{ formatDocumentNumber((data as DiscountRow).number) }}</RouterLink
            >
            <span v-else class="mv-cell-id">{{
                formatDocumentNumber((data as DiscountRow).number)
            }}</span>
        </template>

        <template #cell-belowFloor="{ data }">
            <span v-if="(data as DiscountRow).belowFloor">{{ t('discounts.rows.yes') }}</span>
            <span v-else>—</span>
        </template>

        <template #cell-date="{ data }">
            <MvDateTimeCell :value="(data as DiscountRow).createdAt" />
        </template>

        <template #cell-customer="{ data }">
            <span class="mv-cell-primary" :title="(data as DiscountRow).customer">
                <PartnerNameLinks
                    v-if="(data as DiscountRow).customers.length"
                    :items="
                        (data as DiscountRow).customers.map(c => ({
                            ...c,
                            partner: partners.get(c.key),
                        }))
                    "
                />
                <template v-else>{{ (data as DiscountRow).customer }}</template>
            </span>
        </template>

        <template #cell-partner="{ data }">
            <PartnerCell
                :counterparty-ids="(data as DiscountRow).counterpartyIds"
                :partners="partners"
                :label="(data as DiscountRow).partner"
            />
        </template>

        <template #cell-scope="{ data }">
            <MvStatusBadge :variant="(data as DiscountRow).shared ? 'info' : 'neutral'">{{
                (data as DiscountRow).scope
            }}</MvStatusBadge>
        </template>

        <template #cell-percent="{ data }">
            <span v-if="(data as DiscountRow).percent === null">—</span>
            <span
                v-else
                :class="{ 'discounts-list-table__negative': (data as DiscountRow).percent! < 0 }"
                >{{ (data as DiscountRow).percent }}%</span
            >
        </template>

        <template #cell-validFrom="{ data }">{{
            dateLabel((data as DiscountRow).validFrom)
        }}</template>

        <template #cell-validTo="{ data }">
            <span class="discounts-list-table__valid-to">
                {{ dateLabel((data as DiscountRow).validTo) }}
                <MvPermissionButton
                    v-if="(data as DiscountRow).status === 'expiring-soon'"
                    :allowed="requestGate.allowed.value"
                    :reason="requestGate.reason.value"
                    size="sm"
                    variant="ghost"
                    class="discounts-list-table__renew"
                    @click="emit('renew', data as DiscountRow)"
                    >{{ t('discounts.list.renew') }}</MvPermissionButton
                >
            </span>
        </template>

        <template #cell-status="{ data }">
            <MvStatusBadge :variant="(data as DiscountRow).statusVariant">{{
                (data as DiscountRow).statusLabel
            }}</MvStatusBadge>
        </template>

        <template #cell-justification="{ data }">
            <span class="mv-cell-meta" :title="(data as DiscountRow).justification ?? ''">{{
                (data as DiscountRow).justification ?? '—'
            }}</span>
        </template>
    </MvAdvancedDataTable>
</template>

<style scoped src="./DiscountsListTable.css"></style>
