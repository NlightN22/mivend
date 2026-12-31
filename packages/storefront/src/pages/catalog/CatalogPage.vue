<script setup lang="ts">
import GlossaryHint from '../../components/GlossaryHint.vue';
import { computed, onMounted, ref, toRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { useI18n } from 'vue-i18n';
import { useAuthStore } from '../../stores/auth';
import { useCatalogStore } from '../../stores/catalog';
import { useCategoryPanel } from '../../composables/useCategoryPanel';
import { useProductList } from '../../composables/useProductList';
import { useSearchCapabilities } from '../../composables/useSearchCapabilities';
import {
    MvCatalogFacets,
    MvCharacteristicFilters,
    MvBreadcrumbs,
    MvActiveFilters,
    MvFilterSheet,
    useIsMobileViewport,
} from '@mivend/ui-kit';
import { useActiveFilterChips } from '../../composables/useActiveFilterChips';
import { useCharacteristicFilters } from '../../composables/useCharacteristicFilters';
import { useCatalogFacetLabels } from '../../composables/useCatalogFacetLabels';
import ProductListView from '../../components/ProductListView.vue';
import { resolveScopeLabel } from '../../composables/searchScope';
import { useCatalogSortUrl } from './useCatalogSortUrl';
import { useCatalogFilterUrl } from './useCatalogFilterUrl';
import CatalogAside from './CatalogAside.vue';
// Imports the TS source directly — see the comment in useProductList.ts for why 'shared''s
// compiled package output breaks a Vite production build.
import { findCategoryPath } from '../../../../shared/src/collectionTree';

const route = useRoute();
const router = useRouter();
const { t, n } = useI18n();
const authStore = useAuthStore();
const catalogStore = useCatalogStore();

const {
    searchQuery,
    filters,
    bindFacetGroups,
    toggleFacetValue,
    clearFacetValues,
    setCharacteristic,
    clearCharacteristic,
    resetFilters,
} = useCatalogFilterUrl();
const searchHint = computed(() => {
    if (!searchQuery.value) return undefined;
    return t(authStore.isLoggedIn ? 'productList.memberSearchHint' : 'productList.guestSearchHint');
});
const activeCollectionSlug = computed(() => (route.query.collection as string) || undefined);

const {
    items,
    facetGroups,
    categoryCounts,
    categoryCountsLoading,
    totalItems,
    hasCodeMatches,
    codeMatchesTruncated,
    loading,
    loadError,
    loadErrorInfo,
    loadingMore,
    hasMore,
    viewMode,
    setViewMode,
    sortKey,
    sortOptions,
    priceRangeSupported,
    characteristicKinds,
    load,
    loadMore,
} = useProductList({
    pageSize: 24,
    query: searchQuery,
    filters,
    collectionSlug: activeCollectionSlug,
    initialSort: (route.query.sort as string) || undefined,
});
useCatalogSortUrl(sortKey);
bindFacetGroups(facetGroups);

const formatBound = (v: number | null): string => (v == null ? '' : n(v));

const characteristics = useCharacteristicFilters(
    characteristicKinds,
    filters,
    setCharacteristic,
    clearCharacteristic,
);

// Typed controls and chips exist only when the service reports the capability (and then characteristicKinds).
const { typedCharacteristicFilters } = useSearchCapabilities();

const {
    chips: activeChips,
    remove: removeChip,
    clear: clearChips,
} = useActiveFilterChips(filters, facetGroups, () => ({
    inStock: t('catalogFilters.inStock'),
    price: (min, max) =>
        t('catalogFilters.price', { range: `${formatBound(min)} – ${formatBound(max)}` }),
    characteristic: typedCharacteristicFilters.value ? characteristics.chipLabel : undefined,
}));

const { labels: facetLabels, groups: facetGroupsLabelled } = useCatalogFacetLabels(facetGroups);

const narrow = useIsMobileViewport(960);
const phone = useIsMobileViewport(600);
const filtersOpen = ref(false);
watch(narrow, isNarrow => {
    if (!isNarrow) filtersOpen.value = false;
});

const selectedFacetValues = computed(() => new Set(filters.value.facetValueIds));

const selectedCategorySlug = computed(() => (route.query.collection as string) || undefined);

const categoryPanel = useCategoryPanel(
    toRef(catalogStore, 'collections'),
    selectedCategorySlug,
    searchQuery,
    categoryCounts,
);

const categoryPath = computed(() =>
    selectedCategorySlug.value
        ? findCategoryPath(catalogStore.collections, selectedCategorySlug.value)
        : [],
);

// Always at least [{ label: t('nav.catalog') }] so this block keeps a stable height.
const breadcrumbItems = computed(() => {
    const path = categoryPath.value;
    if (path.length === 0) return [{ label: t('nav.catalog') }];
    return [
        { label: t('nav.catalog'), to: '/catalog' },
        ...path.slice(0, -1).map(n => ({ label: n.name, to: `/catalog?collection=${n.slug}` })),
        { label: path[path.length - 1].name },
    ];
});

// On phones the header search overlay does not show the category, so the results block does.
const phoneScopeLabel = computed(() =>
    phone.value && searchQuery.value
        ? resolveScopeLabel(catalogStore.collections, selectedCategorySlug.value)
        : undefined,
);

const catalogHeading = computed(
    () => categoryPanel.value.current?.name ?? t('catalog.allProducts'),
);

function navigateCategory(slug: string | undefined): void {
    router.push({ query: { ...route.query, collection: slug, fv: undefined } });
}

onMounted(() => {
    load();
    catalogStore.loadCollections();
});
</script>

<template>
    <main class="catalog-page">
        <template v-if="!searchQuery">
            <MvBreadcrumbs
                :aria-label="$t('common.breadcrumb')"
                class="catalog-page__crumbs"
                :items="breadcrumbItems"
            />
            <h1 class="catalog-page__heading">
                {{ catalogHeading }}<GlossaryHint term="catalog" />
            </h1>
        </template>

        <div class="catalog-page__inner">
            <CatalogAside>
                <MvFilterSheet
                    :modal="narrow"
                    :open="filtersOpen"
                    :title="t('catalogFilters.title')"
                    :close-label="t('common.close')"
                    :apply-label="t('catalogFilters.apply', { n: totalItems })"
                    @close="filtersOpen = false"
                >
                    <MvCatalogFacets
                        :facet-groups="facetGroupsLabelled"
                        :labels="facetLabels"
                        :in-stock-only="filters.inStock"
                        :selected-facet-values="selectedFacetValues"
                        :price-min="filters.priceMin"
                        :price-max="filters.priceMax"
                        :show-price="priceRangeSupported"
                        :category-panel="categoryPanel"
                        :category-loading="categoryCountsLoading"
                        :category-more-label="t('catalogNav.more')"
                        :category-less-label="t('catalogNav.less')"
                        :facet-show-all-label="t('catalogNav.showAll')"
                        :facet-collapse-label="t('catalogNav.less')"
                        :facet-clear-label="t('catalogNav.clearSelection')"
                        :facet-search-placeholder="t('catalogNav.search')"
                        @update:in-stock-only="filters = { ...filters, inStock: $event }"
                        @toggle-facet-value="toggleFacetValue"
                        @clear-facet-values="clearFacetValues"
                        @update:price-min="filters = { ...filters, priceMin: $event }"
                        @update:price-max="filters = { ...filters, priceMax: $event }"
                        @navigate-category="navigateCategory"
                        @reset="resetFilters"
                    >
                        <template #characteristics>
                            <MvCharacteristicFilters
                                :fields="characteristics.fields.value"
                                :values="characteristics.values.value"
                                :labels="characteristics.labels.value"
                                @number="characteristics.onNumber"
                                @boolean="characteristics.onBoolean"
                                @text="characteristics.onText"
                            />
                        </template>
                    </MvCatalogFacets>
                </MvFilterSheet>
            </CatalogAside>

            <div class="catalog-page__main">
                <MvActiveFilters
                    class="catalog-page__chips"
                    :chips="activeChips"
                    :clear-label="t('catalogFilters.clearAll')"
                    :remove-label="t('catalogFilters.remove')"
                    @remove="removeChip"
                    @clear="clearChips"
                />
                <ProductListView
                    :items="items"
                    :total-items="totalItems"
                    :has-code-matches="hasCodeMatches"
                    :code-matches-truncated="codeMatchesTruncated"
                    :search-hint="searchHint"
                    :loading="loading"
                    :load-error="loadError"
                    :error-title="loadErrorInfo.title"
                    :error-message="loadErrorInfo.message"
                    :loading-more="loadingMore"
                    :has-more="hasMore"
                    :view-mode="viewMode"
                    :sort-key="sortKey"
                    :sort-options="sortOptions"
                    :title="
                        searchQuery
                            ? t('catalog.searchTitle', { query: searchQuery })
                            : t('catalog.productCatalog')
                    "
                    :show-prices="authStore.isLoggedIn"
                    @update:view-mode="setViewMode($event)"
                    @update:sort-key="sortKey = $event"
                    @load-more="loadMore"
                    :scope-label="phoneScopeLabel"
                    :show-filter-button="narrow"
                    :filter-count="activeChips.length"
                    @open-filters="filtersOpen = true"
                    @remove-scope="navigateCategory(undefined)"
                    @retry="load"
                />
            </div>
        </div>
    </main>
</template>

<style scoped>
.catalog-page {
    max-width: 1440px;
    margin: 0 auto;
    padding: 24px 28px 56px;
}

.catalog-page__crumbs {
    margin-bottom: 14px;
}
.catalog-page__main {
    min-width: 0;
}
.catalog-page__chips {
    margin-bottom: 12px;
}

.catalog-page__heading {
    margin: 0 0 20px;
    font-size: 30px;
    letter-spacing: -0.03em;
    color: var(--app-nav-text-strong);
}

.catalog-page__inner {
    display: grid;
    grid-template-columns: 260px minmax(0, 1fr);
    gap: 22px;
    align-items: start;
}

@media (max-width: 960px) {
    .catalog-page__inner {
        grid-template-columns: minmax(0, 1fr);
    }
}

@media (max-width: 640px) {
    .catalog-page {
        padding-left: 16px;
        padding-right: 16px;
    }
}
</style>
