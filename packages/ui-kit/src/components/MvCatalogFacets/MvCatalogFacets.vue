<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import MvSkeleton from '../MvSkeleton/MvSkeleton.vue';
import MvFacetGroup from '../MvFacetGroup/MvFacetGroup.vue';
import MvCategoryNav, { type CategoryNavPanel } from '../MvCategoryNav/MvCategoryNav.vue';

export interface CatalogFacetsLabels {
    category: string;
    availability: string;
    inStockOnly: string;
    price: string;
    from: string;
    to: string;
    reset: string;
}

const DEFAULT_LABELS: CatalogFacetsLabels = {
    category: 'Category',
    availability: 'Availability',
    inStockOnly: 'In stock only',
    price: 'Price',
    from: 'From',
    to: 'To',
    reset: 'Reset filters',
};

// Mirrors shared/characteristicFacet.ts; ui-kit does not depend on shared.
const CHARACTERISTIC_FACET_PREFIX = 'characteristic:';

const props = withDefaults(
    defineProps<{
        facetGroups: {
            code: string;
            name: string;
            values: { id: string; name: string; count: number; iconUrl?: string | null }[];
        }[];
        inStockOnly: boolean;
        selectedFacetValues: Set<string>;
        priceMin: number | null;
        priceMax: number | null;
        // Storefront hides 'category' (navigated via mega-menu); manager passes [] to show all.
        hiddenFacetCodes?: string[];
        // False when the active search backend cannot filter by price.
        showPrice?: boolean;
        // Siblings/current/children of the selected category; omit to hide the section.
        categoryPanel?: CategoryNavPanel;
        categoryLoading?: boolean;
        categoryMoreLabel?: string;
        categoryLessLabel?: string;
        facetShowAllLabel?: string;
        facetCollapseLabel?: string;
        facetClearLabel?: string;
        facetSearchPlaceholder?: string;
        labels?: Partial<CatalogFacetsLabels>;
    }>(),
    {
        hiddenFacetCodes: () => ['category'],
        showPrice: true,
        categoryLoading: false,
        categoryMoreLabel: undefined,
        categoryLessLabel: undefined,
        facetShowAllLabel: undefined,
        facetCollapseLabel: undefined,
        facetClearLabel: undefined,
        facetSearchPlaceholder: undefined,
        labels: () => ({}),
    },
);

const text = computed<CatalogFacetsLabels>(() => ({ ...DEFAULT_LABELS, ...props.labels }));

const emit = defineEmits<{
    'update:inStockOnly': [v: boolean];
    toggleFacetValue: [id: string];
    clearFacetValues: [ids: string[]];
    'update:priceMin': [v: number | null];
    'update:priceMax': [v: number | null];
    navigateCategory: [slug: string | undefined];
    reset: [];
}>();

const localMin = ref(props.priceMin != null ? String(props.priceMin) : '');
const localMax = ref(props.priceMax != null ? String(props.priceMax) : '');

watch(
    () => props.priceMin,
    v => {
        localMin.value = v != null ? String(v) : '';
    },
);
watch(
    () => props.priceMax,
    v => {
        localMax.value = v != null ? String(v) : '';
    },
);

let minTimer: ReturnType<typeof setTimeout>;
let maxTimer: ReturnType<typeof setTimeout>;

function onMinInput(e: Event): void {
    const raw = (e.target as HTMLInputElement).value;
    localMin.value = raw;
    clearTimeout(minTimer);
    minTimer = setTimeout(() => {
        const n = raw === '' ? null : Number(raw);
        emit('update:priceMin', n != null && !isNaN(n) ? n : null);
    }, 600);
}

function onMaxInput(e: Event): void {
    const raw = (e.target as HTMLInputElement).value;
    localMax.value = raw;
    clearTimeout(maxTimer);
    maxTimer = setTimeout(() => {
        const n = raw === '' ? null : Number(raw);
        emit('update:priceMax', n != null && !isNaN(n) ? n : null);
    }, 600);
}
</script>

<template>
    <aside class="catalog-facets">
        <div v-if="categoryPanel" class="catalog-facets__block">
            <h2 class="catalog-facets__block-title">{{ text.category }}</h2>
            <div v-if="categoryLoading" class="catalog-facets__skeleton">
                <MvSkeleton
                    v-for="w in ['90%', '75%', '82%', '65%', '78%']"
                    :key="w"
                    :width="w"
                    height="18px"
                />
            </div>
            <MvCategoryNav
                v-else
                :panel="categoryPanel"
                :more-label="categoryMoreLabel"
                :less-label="categoryLessLabel"
                @navigate="emit('navigateCategory', $event)"
            />
        </div>

        <div class="catalog-facets__block">
            <h2 class="catalog-facets__block-title">{{ text.availability }}</h2>
            <label class="catalog-facets__check">
                <input
                    type="checkbox"
                    :checked="inStockOnly"
                    @change="
                        emit('update:inStockOnly', ($event.target as HTMLInputElement).checked)
                    "
                />
                <span>{{ text.inStockOnly }}</span>
            </label>
        </div>

        <div v-if="showPrice" class="catalog-facets__block">
            <h2 class="catalog-facets__block-title">{{ text.price }}</h2>
            <div class="catalog-facets__price-row">
                <div class="catalog-facets__price-field">
                    <span class="catalog-facets__price-label">{{ text.from }}</span>
                    <input
                        class="catalog-facets__price-input"
                        type="number"
                        min="0"
                        :value="localMin"
                        placeholder="0"
                        @input="onMinInput"
                    />
                </div>
                <div class="catalog-facets__price-field">
                    <span class="catalog-facets__price-label">{{ text.to }}</span>
                    <input
                        class="catalog-facets__price-input"
                        type="number"
                        min="0"
                        :value="localMax"
                        placeholder="∞"
                        @input="onMaxInput"
                    />
                </div>
            </div>
        </div>

        <div
            v-for="group in facetGroups.filter(g => !hiddenFacetCodes.includes(g.code))"
            :key="group.code"
            class="catalog-facets__block"
        >
            <MvFacetGroup
                :title="group.name"
                :values="group.values"
                :selected="selectedFacetValues"
                :show-all-label="facetShowAllLabel"
                :collapse-label="facetCollapseLabel"
                :clear-label="facetClearLabel"
                :search-placeholder="facetSearchPlaceholder"
                :plain="group.code.startsWith(CHARACTERISTIC_FACET_PREFIX)"
                @toggle="emit('toggleFacetValue', $event)"
                @clear="emit('clearFacetValues', $event)"
            />
        </div>

        <slot name="characteristics" />

        <div class="catalog-facets__block">
            <button class="catalog-facets__reset" type="button" @click="emit('reset')">
                {{ text.reset }}
            </button>
        </div>
    </aside>
</template>

<style scoped>
.catalog-facets {
    min-width: 0;
    border-radius: 20px;
    background: var(--app-surface);
    box-shadow: 0 14px 36px var(--app-ink-08);
    padding: 18px;
    border: 1px solid var(--app-border-glass);
}

.catalog-facets__block {
    border-top: 1px solid var(--app-nav-border);
    padding-top: 14px;
    margin-top: 14px;
}

.catalog-facets__block:first-child {
    border-top: none;
    padding-top: 0;
    margin-top: 0;
}

.catalog-facets__block-title {
    margin: 0 0 10px;
    font-size: 11px;
    font-weight: 900;
    text-transform: uppercase;
    letter-spacing: 0.05em;
    color: var(--app-text-body2);
}

.catalog-facets__check {
    display: flex;
    align-items: center;
    gap: 9px;
    color: var(--app-text-body3);
    font-size: 14px;
    margin: 8px 0;
    cursor: pointer;
}

.catalog-facets__check input {
    accent-color: var(--el-color-primary);
}

.catalog-facets__price-row {
    display: flex;
    gap: 8px;
}

.catalog-facets__price-field {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 4px;
}

.catalog-facets__price-label {
    font-size: 11px;
    font-weight: 700;
    color: var(--app-text-placeholder);
    text-transform: uppercase;
    letter-spacing: 0.04em;
}

.catalog-facets__price-input {
    width: 100%;
    height: 36px;
    border: 1.5px solid var(--app-nav-border-strong);
    border-radius: 10px;
    padding: 0 10px;
    font-size: 13px;
    font-weight: 700;
    color: var(--app-text-body2);
    background: var(--app-fill-faint);
    font-family: inherit;
    outline: none;
    box-sizing: border-box;
    -moz-appearance: textfield;
}

.catalog-facets__price-input::-webkit-inner-spin-button,
.catalog-facets__price-input::-webkit-outer-spin-button {
    -webkit-appearance: none;
}

.catalog-facets__price-input:focus {
    border-color: var(--el-color-primary);
    background: var(--app-surface);
}

.catalog-facets__reset {
    width: 100%;
    height: 36px;
    border: 1.5px solid var(--app-nav-border-strong);
    border-radius: 10px;
    background: transparent;
    color: var(--app-nav-label);
    font-size: 13px;
    font-weight: 700;
    cursor: pointer;
    font-family: inherit;
    transition:
        border-color 0.15s,
        color 0.15s;
}

.catalog-facets__reset:hover {
    border-color: var(--el-color-primary);
    color: var(--el-color-primary);
}

.catalog-facets__skeleton {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 4px 0;
}

.catalog-facets__count {
    color: var(--app-text-placeholder);
    font-size: 12px;
}
</style>
