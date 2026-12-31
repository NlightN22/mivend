<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed, toRef, watch, onMounted } from 'vue';
import { MvPagination, useUrlState } from '@mivend/ui-kit';
import AccountSidebar from '../account/AccountSidebar.vue';
import OrderCard from './OrderCard.vue';
import OrdersAside from './OrdersAside.vue';
import { useOrders } from './useOrders';
import { useI18n } from 'vue-i18n';
import {
    DEFAULT_SOURCE,
    DEFAULT_STATUS,
    SOURCE_FILTERS,
    buildStatusFilters,
    resolveStatusFilter,
    sourceIsExternal,
} from './orderFilters';
import { useOrderStatusesStore } from '../../stores/orderStatuses';
import { usePaginationLabels } from '../../composables/usePaginationLabels';

const paginationLabels = usePaginationLabels();

const { orders, totalItems, loading, load } = useOrders();

const PAGE_SIZE = 20;

const { filters: urlState, page } = useUrlState(
    { status: DEFAULT_STATUS, source: DEFAULT_SOURCE, q: '' },
    { typingKeys: ['q'] },
);
const activeFilter = toRef(urlState, 'status');
const activeSource = toRef(urlState, 'source');
const searchQuery = toRef(urlState, 'q');

const statuses = useOrderStatusesStore();

const { t, te } = useI18n();

const statusFilters = computed(() => buildStatusFilters(statuses.groups));

async function reload(): Promise<void> {
    await statuses.load();
    // Without the dictionary the 'Active' filter has no final codes and would list terminal orders.
    if (!statuses.loaded) return;
    const filter = resolveStatusFilter(statusFilters.value, activeFilter.value);
    void load({
        take: PAGE_SIZE,
        skip: (page.value - 1) * PAGE_SIZE,
        search: searchQuery.value.trim() || undefined,
        erpStatuses: filter.groups ? statuses.codesInGroups(filter.groups) : undefined,
        excludeErpStatuses: filter.excludeFinal ? statuses.finalCodes : undefined,
        isExternal: sourceIsExternal(activeSource.value),
    });
}

watch([activeFilter, activeSource, searchQuery, page], () => void reload());

onMounted(() => void reload());
</script>

<template>
    <div class="orders-layout">
        <AccountSidebar />

        <section class="orders-content">
            <div class="orders-toolbar">
                <div>
                    <h1 class="orders-title">
                        {{ $t('orders.myOrders') }}<GlossaryHint term="orders" />
                    </h1>
                    <p class="orders-subtitle">
                        {{ $t('orders.subtitle') }}
                    </p>
                </div>
                <input
                    v-model="searchQuery"
                    class="toolbar-search"
                    :placeholder="$t('orders.searchPlaceholder')"
                />
            </div>

            <div class="filter-chips">
                <button
                    v-for="f in statusFilters"
                    :key="f.key"
                    class="chip"
                    :class="{ active: activeFilter === f.key }"
                    @click="activeFilter = f.key"
                >
                    {{ f.labelKey && te(f.labelKey) ? t(f.labelKey) : f.label }}
                </button>
            </div>

            <div class="filter-chips">
                <button
                    v-for="s in SOURCE_FILTERS"
                    :key="s.key"
                    class="chip"
                    :class="{ active: activeSource === s.key }"
                    @click="activeSource = s.key"
                >
                    {{ t(s.labelKey) }}
                </button>
            </div>

            <div v-if="loading" class="orders-state">{{ $t('orders.loading') }}</div>

            <div v-else-if="orders.length === 0" class="orders-state">
                {{ $t('orders.notFound') }}
            </div>

            <div v-else class="orders-page-grid">
                <div class="orders-page-list">
                    <MvPagination
                        v-bind="paginationLabels"
                        :page="page"
                        :page-size="PAGE_SIZE"
                        :total="totalItems"
                        @update:page="page = $event"
                    />
                    <OrderCard v-for="order in orders" :key="order.id" :order="order" />
                    <MvPagination
                        v-bind="paginationLabels"
                        :page="page"
                        :page-size="PAGE_SIZE"
                        :total="totalItems"
                        @update:page="page = $event"
                    />
                </div>
                <OrdersAside />
            </div>
        </section>
    </div>
</template>

<style scoped>
.orders-layout {
    display: grid;
    grid-template-columns: 250px minmax(0, 1fr);
    gap: 24px;
    align-items: start;
    max-width: 1440px;
    margin: 0 auto;
    padding: 24px 28px 56px;
}

.orders-content {
    min-width: 0;
}

.orders-toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    margin-bottom: 18px;
}

.orders-title {
    margin: 0 0 6px;
    font-size: clamp(32px, 3vw, 44px);
    line-height: 1;
    letter-spacing: -0.055em;
}

.orders-subtitle {
    margin: 0;
    color: var(--app-nav-label);
    font-size: 14px;
    line-height: 1.45;
}

.toolbar-search {
    width: min(420px, 100%);
    min-height: 46px;
    border: 1px solid var(--app-nav-border-strong);
    border-radius: 16px;
    background: var(--app-surface);
    padding: 0 16px;
    font-family: inherit;
    font-size: 14px;
    outline: none;
    flex-shrink: 0;
}

.toolbar-search:focus {
    border-color: var(--el-color-primary);
}

.filter-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-bottom: 18px;
}

.chip {
    min-height: 36px;
    display: inline-flex;
    align-items: center;
    gap: 7px;
    padding: 0 13px;
    border-radius: 999px;
    border: 1px solid var(--app-nav-border-strong);
    background: var(--app-surface);
    color: var(--app-text-body2);
    font-weight: 850;
    font-size: 13px;
    font-family: inherit;
    cursor: pointer;
    transition: 0.14s ease;
}

.chip:hover {
    background: var(--el-bg-color-page);
}

.chip.active {
    background: var(--app-brand-fill);
    border-color: var(--el-color-primary);
    color: var(--app-on-accent);
}

.orders-state {
    color: var(--app-nav-label);
    font-size: 14px;
    padding: 32px 0;
    text-align: center;
}

.orders-page-grid {
    display: grid;
    grid-template-columns: minmax(0, 1fr) 330px;
    gap: 22px;
    align-items: start;
}

.orders-page-list {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 12px;
}

@media (max-width: 1180px) {
    .orders-page-grid {
        grid-template-columns: minmax(0, 1fr);
    }
}

@media (max-width: 960px) {
    .orders-layout {
        grid-template-columns: minmax(0, 1fr);
    }
}

@media (max-width: 760px) {
    .orders-layout {
        padding-left: 16px;
        padding-right: 16px;
    }
    .orders-toolbar {
        display: grid;
        grid-template-columns: minmax(0, 1fr);
    }
    .toolbar-search {
        width: 100%;
    }
}
</style>
