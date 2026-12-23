<script setup lang="ts">
import { brandOf } from '../../utils/brand';
import { facetSpecs } from '../../utils/productSpecs';
import { ref, computed, onMounted, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useI18n } from 'vue-i18n';
import {
    MvErrorState,
    MvProductGallery,
    MvProductMainCards,
    stockVariantFromLevel,
} from '@mivend/ui-kit';
import { useAuthStore } from '../../stores/auth';
import { assetUrl } from '../../composables/assetUrl';
import { useCartActions } from '../../composables/useCartActions';
import { flatPercentOf, useTierProgressView } from '../../composables/useTierProgressView';
import { useProductFavorite } from '../../composables/useProductFavorite';
import { useCatalogStore } from '../../stores/catalog';
import { filterVisibleCrumbs } from '../../../../shared/src/collectionTree';
import { shopApi } from '../../api/client';
import { describeLoadError, type LoadErrorText } from '../../api/describeLoadError';
import { ProductDetailDocument, type ProductDetailQuery } from '../../api/generated/graphql';
import ProductBuyPanel from './ProductBuyPanel.vue';
import { nearestPackOf, salesUnitLabels, salesUnitOf } from '../../composables/useSalesUnit';
import ProductSkeleton from './ProductSkeleton.vue';
import { useProductLabels } from '../../composables/useProductLabels';
import { pieceWeightKg } from '../../utils/pieceWeight';

type Product = NonNullable<ProductDetailQuery['product']>;

const route = useRoute();
const { t } = useI18n();
const labels = useProductLabels();
const authStore = useAuthStore();
const { cartLineFor, onAddToCart, onUpdateQty } = useCartActions();
const catalogStore = useCatalogStore();

const product = ref<Product | null>(null);
const loading = ref(true);
const error = ref<LoadErrorText | null>(null);

const galleryImages = computed(() =>
    (product.value?.assets ?? []).map(a => ({
        thumb: assetUrl(a.preview, 'thumb'),
        full: assetUrl(a.preview, 'large'),
    })),
);
const variant = computed(() => product.value?.variants[0]);
const tierProgress = useTierProgressView(
    computed(() => product.value?.id),
    computed(() => variant.value?.id),
    computed(() => flatPercentOf(variant.value?.customerPrice, variant.value?.compareAtPrice)),
);
const { isFavorited, toggleFavorite } = useProductFavorite(
    computed(() => product.value?.id),
    computed(() => variant.value?.id),
);
const packagesOnly = ref(false);
const multiplicityEnforced = ref(false);
const nearestPack = computed(() =>
    packagesOnly.value
        ? null
        : nearestPackOf(variant.value?.customFields, product.value?.packagingLevels ?? []),
);
const salesUnit = computed(() => salesUnitOf(variant.value?.customFields, packagesOnly.value));
const unitLabels = computed(() => salesUnitLabels(salesUnit.value));
const unitChips = computed(() => {
    const own = variant.value?.customFields;
    const soldRatio = salesUnit.value?.ratio ?? 1;
    const all = [
        { name: t('units.pc'), ratioToBase: 1 },
        ...(own?.unitName && own.unitRatioToBase && own.unitRatioToBase !== 1
            ? [{ name: own.unitName, ratioToBase: own.unitRatioToBase }]
            : []),
        ...(product.value?.packagingLevels ?? []),
    ];
    const seen = new Set<string>();
    return all
        .filter(
            u => !seen.has(`${u.name}|${u.ratioToBase}`) && seen.add(`${u.name}|${u.ratioToBase}`),
        )
        .sort((a, b) => a.ratioToBase - b.ratioToBase)
        .map(u => ({ ...u, active: u.ratioToBase === soldRatio }));
});
const brand = computed(() => brandOf(product.value?.manufacturer));

// A product can belong to several collections; the deepest one (most breadcrumbs) gives the
// most specific real ancestry path to show — breadcrumbs = [root, ...ancestors, self].
const deepestCollection = computed(
    () =>
        [...(product.value?.collections ?? [])].sort(
            (a, b) => b.breadcrumbs.length - a.breadcrumbs.length,
        )[0],
);
const breadcrumbItems = computed(() => {
    const deepest = deepestCollection.value;
    const trail = deepest
        ? filterVisibleCrumbs(deepest.breadcrumbs, catalogStore.collections).map(c => ({
              label: c.name,
              to: `/catalog?collection=${c.slug}`,
          }))
        : [];
    return [
        { label: t('catalogNav.home'), to: '/' },
        { label: t('nav.catalog'), to: '/catalog' },
        ...trail,
        { label: product.value?.name ?? '' },
    ];
});
const extraSpecs = computed(() => {
    const weight = pieceWeightKg(variant.value?.customFields);
    const code = product.value?.customFields?.manufacturerPartNumber;
    return [
        ...(code ? [{ label: t('product.manufacturerCode'), value: code }] : []),
        ...facetSpecs(product.value?.facetValues ?? []),
        ...(weight
            ? [{ label: t('product.weight'), value: t('units.kg', { value: weight }) }]
            : []),
    ];
});
const category = computed(() => deepestCollection.value?.name ?? '');
const stockVariantLabel = computed(() => stockVariantFromLevel(variant.value?.stockLevel));

async function fetchData(slug: string) {
    loading.value = true;
    error.value = null;
    try {
        const detailRes = await shopApi(ProductDetailDocument, { slug });
        product.value = detailRes.product ?? null;
        packagesOnly.value = detailRes.packagesOnlySales;
        multiplicityEnforced.value = detailRes.multiplicityEnforced;
    } catch (e) {
        error.value = describeLoadError(e);
    } finally {
        loading.value = false;
    }
}

watch(
    () => route.params.slug,
    slug => {
        if (slug) fetchData(slug as string);
    },
);
onMounted(() => {
    fetchData(route.params.slug as string);
    catalogStore.loadCollections();
});
</script>

<template>
    <main class="product-page">
        <ProductSkeleton v-if="loading" />
        <MvErrorState
            v-else-if="error"
            :title="error.title"
            :message="error.message"
            :retry-label="t('common.retry')"
            @retry="fetchData(route.params.slug as string)"
        />
        <MvNotice v-else-if="!product" variant="error">{{ t('product.notFound') }}</MvNotice>

        <template v-else>
            <MvBreadcrumbs
                :aria-label="$t('common.breadcrumb')"
                class="product-page__crumbs"
                :items="breadcrumbItems"
            />

            <div class="product-page__layout">
                <MvProductGallery
                    class="product-page__gallery"
                    :product-name="product.name"
                    :images="galleryImages"
                    :is-favorited="isFavorited"
                    @toggle-favorite="toggleFavorite"
                />

                <MvProductMainCards
                    :name="product.name"
                    :sku="variant?.sku ?? ''"
                    :description="product.description"
                    :brand="brand"
                    :category="category"
                    :full-name="product.customFields?.fullName ?? ''"
                    :multiplicity="variant?.customFields?.multiplicity ?? 1"
                    :unit-label="unitLabels.unit"
                    :multiplicity-label="unitLabels.multiplicity"
                    :show-multiplicity="multiplicityEnforced"
                    :packaging-levels="product.packagingLevels"
                    :units="unitChips"
                    :extra-specs="extraSpecs"
                    :stock-variant-label="stockVariantLabel"
                    :related="[]"
                    :labels="labels.mainCards"
                    :stock-labels="labels.stock"
                />

                <ProductBuyPanel
                    class="product-page__side"
                    :price="
                        variant?.customerPrice != null ? variant.customerPrice / 100 : undefined
                    "
                    :compare-at-price="
                        variant?.compareAtPrice != null ? variant.compareAtPrice / 100 : undefined
                    "
                    :currency="variant?.currencyCode ?? 'RUB'"
                    :stock-level="variant?.stockLevel"
                    :show-prices="authStore.isLoggedIn"
                    :cart-qty="cartLineFor(variant?.id)?.quantity ?? 0"
                    :cart-line-id="cartLineFor(variant?.id)?.id"
                    :sales-unit="salesUnit"
                    :nearest-pack="nearestPack"
                    :tier-progress="tierProgress"
                    :required-multiple="
                        multiplicityEnforced ? (variant?.customFields?.multiplicity ?? 1) : 1
                    "
                    @add-to-cart="
                        (qty: number) => onAddToCart(variant?.id, variant?.customFields, qty)
                    "
                    @update-cart-qty="onUpdateQty"
                />
            </div>
        </template>
    </main>
</template>

<style scoped>
.product-page {
    max-width: 1440px;
    margin: 0 auto;
    padding: 24px 28px 56px;
}

.product-page__crumbs {
    margin-bottom: 20px;
}

.product-page__layout {
    display: grid;
    grid-template-columns: minmax(320px, 460px) minmax(0, 1fr) 300px;
    gap: 20px;
    align-items: start;
}

.product-page__gallery {
    position: sticky;
    top: 92px;
}
.product-page__side {
    position: sticky;
    top: 92px;
}

@media (max-width: 1200px) {
    .product-page__layout {
        grid-template-columns: minmax(280px, 380px) minmax(0, 1fr) 270px;
    }
}
@media (max-width: 960px) {
    .product-page__layout {
        grid-template-columns: minmax(0, 1fr);
    }
    .product-page__gallery,
    .product-page__side {
        position: static;
    }
}
@media (max-width: 640px) {
    .product-page {
        padding-left: 16px;
        padding-right: 16px;
    }
}
</style>
