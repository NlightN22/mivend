<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { IconPackage } from '@tabler/icons-vue';
import ShortOfStockMark from '../../components/ShortOfStockMark.vue';
import CartLinePrice from '../../components/CartLinePrice.vue';
import { assetUrl } from '../../composables/assetUrl';
import { brandOf } from '../../utils/brand';
import { useCartStore, type CartLine } from '../../stores/cart';
import { usePackagesOnly } from '../../composables/usePackagesOnly';
import { baseToPacks, salesUnitOf } from '../../composables/useSalesUnit';

const { t } = useI18n();
const cartStore = useCartStore();
const { packagesOnly, load: loadPackagesOnly } = usePackagesOnly();
void loadPackagesOnly();

function quantityLabel(line: CartLine): string {
    const unit = salesUnitOf(line.productVariant.customFields, packagesOnly.value);
    return unit
        ? `${baseToPacks(line.quantity, unit)} ${unit.name}`
        : t('units.pieces', { n: line.quantity });
}

function metaLabel(line: CartLine): string {
    const brand = brandOf(line.productVariant.product.manufacturer);
    return [brand, quantityLabel(line), line.productVariant.sku].filter(Boolean).join(' · ');
}

const lineCount = computed(() => cartStore.lines.length);
const totalQty = computed(() => cartStore.totalQuantity);
</script>

<template>
    <article class="checkout-items">
        <div class="checkout-items__head">
            <div>
                <h2 class="checkout-items__title">{{ $t('checkout.yourOrder') }}</h2>
                <p class="checkout-items__subtitle">
                    {{
                        $t('cartSummary.count', {
                            items: $t('cart.items', lineCount),
                            qty: totalQty,
                        })
                    }}
                </p>
            </div>
            <RouterLink class="checkout-items__edit-btn" to="/cart">{{
                $t('checkout.edit')
            }}</RouterLink>
        </div>

        <div class="checkout-items__list">
            <div v-for="line in cartStore.lines" :key="line.id" class="checkout-items__row">
                <div class="checkout-items__img">
                    <img
                        v-if="line.featuredAsset"
                        :src="assetUrl(line.featuredAsset.preview, 'thumb')"
                        :alt="line.productVariant.product.name"
                        loading="lazy"
                    />
                    <IconPackage v-else :size="24" stroke-width="1.6" aria-hidden="true" />
                </div>
                <div class="checkout-items__info">
                    <div class="checkout-items__name">
                        {{ line.productVariant.product.name }}
                        <ShortOfStockMark v-if="line.shortOfStock" />
                    </div>
                    <div class="checkout-items__meta">
                        {{ metaLabel(line) }}
                    </div>
                </div>
                <div class="checkout-items__prices">
                    <CartLinePrice
                        :line="line"
                        :currency="line.productVariant.currencyCode"
                        kind="unit"
                    />
                    <CartLinePrice
                        :line="line"
                        :currency="line.productVariant.currencyCode"
                        kind="total"
                    />
                </div>
            </div>
        </div>
    </article>
</template>

<style scoped>
.checkout-items {
    background: var(--app-surface);
    border: 1px solid var(--app-border-glass);
    border-radius: 28px;
    box-shadow: 0 14px 36px var(--app-ink-08);
    padding: 22px;
}

.checkout-items__head {
    display: flex;
    justify-content: space-between;
    align-items: flex-start;
    gap: 16px;
    margin-bottom: 16px;
}

.checkout-items__title {
    margin: 0 0 5px;
    font-size: 24px;
    letter-spacing: -0.045em;
}

.checkout-items__subtitle {
    margin: 0;
    color: var(--app-nav-label);
    font-size: 14px;
}

.checkout-items__edit-btn {
    border: 0;
    min-height: 40px;
    border-radius: 13px;
    padding: 0 14px;
    background: var(--app-fill-soft);
    color: var(--app-text-deep);
    font-weight: 800;
    cursor: pointer;
    white-space: nowrap;
    font: inherit;
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    text-decoration: none;
}

.checkout-items__list {
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    gap: 8px;
}

.checkout-items__row {
    min-height: 68px;
    padding: 10px 12px;
    border: 1px solid var(--app-nav-border);
    border-radius: 18px;
    background: var(--app-fill-faint);
    display: grid;
    grid-template-columns: 52px minmax(0, 1fr) auto;
    gap: 12px;
    align-items: center;
}

.checkout-items__img {
    width: 52px;
    height: 52px;
    border-radius: 15px;
    display: grid;
    place-items: center;
    background: var(--app-surface);
    border: 1px solid var(--app-nav-border);
    color: var(--app-nav-label);
    overflow: hidden;
}

.checkout-items__img img {
    width: 100%;
    height: 100%;
    object-fit: cover;
}

.checkout-items__name {
    font-weight: 800;
    line-height: 1.25;
    margin-bottom: 4px;
    font-size: 14px;
}

.checkout-items__meta {
    color: var(--app-nav-label);
    font-size: 12px;
    font-weight: 700;
}

.checkout-items__prices {
    display: flex;
    gap: 20px;
}

@media (max-width: 900px) {
    .checkout-items__row {
        grid-template-columns: 52px minmax(0, 1fr);
    }
    .checkout-items__prices {
        grid-column: 2;
    }
}
</style>
