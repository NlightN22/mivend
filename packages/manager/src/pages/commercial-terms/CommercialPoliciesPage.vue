<script setup lang="ts">
import CommercialTermsTabs from '../../components/commercial-terms/CommercialTermsTabs.vue';
import { computed, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import {
    MvAdvancedDataTable,
    MvButton,
    MvErrorState,
    MvFilterChips,
    MvStatusBadge,
    useDataTableState,
    type FilterChip,
} from '@mivend/ui-kit';
import { POLICY_COLUMNS } from '../../components/settings/policies/policyColumns';
import { useCommercialPolicies } from '../../composables/useCommercialPolicies';
import { formatDate } from '../../i18n/format';
import { STATUS_VARIANT, type PolicyKind } from '../../utils/commercialPolicyForm';

const route = useRoute();
const router = useRouter();
const { t } = useI18n();
const kind = route.meta.policyKind as PolicyKind;
const path = `/commercial-terms/${route.meta.policyPath as string}`;
const { items, totalItems, loading, failed, filters, page, reload } = useCommercialPolicies(kind);

const { state: tableState } = useDataTableState<{ [key: string]: unknown; search: string }>(
    `commercial-policies-${kind}-v1`,
    {
        columnOrder: POLICY_COLUMNS.map(c => c.field),
        columnWidths: Object.fromEntries(POLICY_COLUMNS.map(c => [c.field, c.width])),
        hiddenColumns: [],
        sort: filters.sort ? [{ field: filters.sort, order: filters.dir === 'ASC' ? 1 : -1 }] : [],
        filters: { search: filters.q },
        pageSize: Number(filters.size),
    },
    { columns: POLICY_COLUMNS, allowedFilterKeys: [], externallyOwned: { filterKeys: ['search'] } },
);
watch(
    () => tableState.value.filters.search,
    value => {
        filters.q = value ?? '';
    },
);
watch(
    () => filters.q,
    value => {
        tableState.value.filters.search = value;
    },
);
watch(
    () => [tableState.value.sort, tableState.value.pageSize] as const,
    ([sort, size]) => {
        filters.sort = sort[0]?.field ?? '';
        filters.dir = sort[0]?.order === -1 ? 'DESC' : 'ASC';
        filters.size = String(size);
    },
    { deep: true },
);

const chips = computed<FilterChip[]>(() =>
    ['all', 'draft', 'published', 'retired'].map(key => ({
        key,
        label: t(`commercialPolicies.view.${key}`),
    })),
);
const rows = computed(() => items.value.map(v => ({ ...v })));
</script>

<template>
    <div class="policies-page">
        <CommercialTermsTabs />
        <h1 class="policies-page__title">{{ t(`commercialPolicies.title.${kind}`) }}</h1>
        <p class="policies-page__hint">{{ t(`commercialPolicies.hint.${kind}`) }}</p>
        <p>
            <MvButton
                native-type="button"
                data-testid="policy-create"
                @click="router.push(`${path}/new`)"
                >{{ t(`commercialPolicies.create.${kind}`) }}</MvButton
            >
        </p>
        <MvAdvancedDataTable
            v-model:table-state="tableState"
            :columns="POLICY_COLUMNS"
            :rows="rows"
            :loading="loading"
            :total-items="totalItems"
            :page="page"
            data-key="uuid"
            :row-height-px="56"
            :header-height-px="56"
            :search="{
                filterKey: 'search',
                placeholder: t('commercialPolicies.searchPlaceholder'),
            }"
            :default-filters="{ search: '' }"
            :empty-message="loading ? '' : t('commercialPolicies.empty')"
            @update:page="page = $event"
            @reset-page="page = 1"
            @row-click="router.push(`${path}/${$event.row.policyUuid}`)"
        >
            <template #empty>
                <MvErrorState
                    v-if="failed"
                    :title="t('commercialPolicies.loadFailedTitle')"
                    :message="t('commercialPolicies.loadFailedMessage')"
                    :retry-label="t('common.retry')"
                    @retry="reload"
                />
                <template v-else>{{ loading ? '' : t('commercialPolicies.empty') }}</template>
            </template>
            <template #toolbar-start>
                <MvFilterChips
                    :chips="chips"
                    :active="filters.status"
                    @select="filters.status = String($event)"
                />
            </template>
            <template #cell-number="{ data }">
                <RouterLink :to="`${path}/${data.policyUuid}`" @click.stop
                    >№ {{ data.number }}</RouterLink
                >
            </template>
            <template #cell-status="{ data }">
                <MvStatusBadge :variant="STATUS_VARIANT[data.status] ?? 'neutral'">{{
                    t(`commercialPolicies.status.${data.status}`)
                }}</MvStatusBadge>
            </template>
            <template #cell-enforcement="{ data }">
                <MvStatusBadge :variant="data.enforcement === 'applied' ? 'success' : 'warning'">{{
                    t(`commercialPolicies.enforcement.${data.enforcement}`)
                }}</MvStatusBadge>
            </template>
            <template #cell-validFrom="{ data }">{{ formatDate(data.validFrom) }}</template>
            <template #cell-validTo="{ data }">{{ formatDate(data.validTo) }}</template>
        </MvAdvancedDataTable>
    </div>
</template>

<style scoped>
.policies-page__title {
    margin: 0 0 6px;
    font-size: 24px;
    letter-spacing: -0.03em;
}

.policies-page__hint {
    margin: 0 0 14px;
    color: var(--app-text-body2);
    font-size: 14px;
    max-width: 720px;
}
</style>
