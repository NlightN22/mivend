<script setup lang="ts">
import { formatNumber } from '../../i18n/format';
import { ref, computed, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { useProductLabels } from '../../composables/useProductLabels';
import { IconPackage } from '@tabler/icons-vue';
import {
    MvCheckbox,
    MvFavoriteButton,
    MvStatusBadge,
    MvTooltip,
    stockVariantFromLevel,
} from '@mivend/ui-kit';
import { assetUrl } from '../../composables/assetUrl';
import { useFavoritesStore } from '../../stores/favorites';
import { useCartStore, type CartLine } from '../../stores/cart';
import ShortOfStockMark from '../../components/ShortOfStockMark.vue';
import { isShortSecured, securedNumber } from '../../components/securedCount';
import CartLinePrice from '../../components/CartLinePrice.vue';
import CartNextBenefit from './CartNextBenefit.vue';
import LinePriceExplanation from '../orders/LinePriceExplanation.vue';
import { brandOf } from '../../utils/brand';
import { usePackagesOnly } from '../../composables/usePackagesOnly';
import {
    baseToPacks,
    nearestPackOf,
    packsToBase,
    salesUnitOf,
} from '../../composables/useSalesUnit';
import { formatTierValue } from '../../utils/discount';
import { discountLineReason, discountTierReachedReason } from '../../utils/discountMessages';
import { pieceWeightKg } from '../../utils/pieceWeight';

const props = defineProps<{ line: CartLine; checked: boolean }>();
const emit = defineEmits<{ 'update:checked': [value: boolean] }>();

const { t } = useI18n();
const labels = useProductLabels();
const cartStore = useCartStore();
const favoritesStore = useFavoritesStore();
const { packagesOnly, load: loadPackagesOnly } = usePackagesOnly();
void loadPackagesOnly();
const salesUnit = computed(() =>
    salesUnitOf(props.line.productVariant.customFields, packagesOnly.value),
);
const stepperQty = computed(() =>
    salesUnit.value ? baseToPacks(qty.value, salesUnit.value) : qty.value,
);
const packInfo = computed(() =>
    nearestPackOf(
        props.line.productVariant.customFields,
        props.line.productVariant.product.packagingLevels,
    ),
);
const isFavorited = computed(() => favoritesStore.has(props.line.productVariant.id));
function toggleFavorite(): void {
    favoritesStore.toggle(props.line.productVariant.id, props.line.productVariant.product.id);
}
const qty = ref(props.line.quantity);
const confirmingRemove = ref(false);

watch(
    () => props.line.quantity,
    v => {
        qty.value = v;
    },
);

const brand = computed(() => brandOf(props.line.productVariant.product.manufacturer));

const totalWeightKg = computed(() => {
    const weight = pieceWeightKg(props.line.productVariant.customFields);
    return weight != null ? weight * props.line.quantity : null;
});

const discountPercent = computed(() => {
    const { discountedUnitPriceWithTax, compareAtPrice } = props.line;
    if (compareAtPrice == null || discountedUnitPriceWithTax == null) return null;
    const percent = Math.round((1 - discountedUnitPriceWithTax / compareAtPrice) * 100);
    return percent > 0 ? percent : null;
});

const discountReason = computed(() => {
    const tp = props.line.tierProgress;
    if (tp?.currentPercent) {
        return discountTierReachedReason(
            tp.facetName,
            formatTierValue(tp.current, tp.metric),
            tp.currentPercent,
        );
    }
    if (!brand.value || discountPercent.value == null) return null;
    return discountLineReason(brand.value, discountPercent.value);
});

const shortSecured = computed(() =>
    isShortSecured(props.line.quantity, props.line.securedQuantity),
);
const shortHint = computed((): string | undefined => {
    if (!shortSecured.value) return undefined;
    const ratio = salesUnit.value?.ratio;
    const count = t('secured.of', {
        secured: securedNumber(props.line.securedQuantity ?? 0, ratio),
        ordered: securedNumber(props.line.quantity, ratio),
    });
    return t('secured.inStock', { count });
});

const stockVariant = computed(() => stockVariantFromLevel(props.line.productVariant.stockLevel));

async function onQtyChange(newQty: number): Promise<void> {
    if (newQty === 0) {
        confirmingRemove.value = true;
        return;
    }
    const baseQty = salesUnit.value ? packsToBase(newQty, salesUnit.value) : newQty;
    qty.value = baseQty;
    await cartStore.adjustItem(props.line.id, baseQty);
}

async function confirmRemove(): Promise<void> {
    confirmingRemove.value = false;
    await cartStore.removeItem(props.line.id);
}

function cancelRemove(): void {
    confirmingRemove.value = false;
}
</script>

<template>
    <article class="cart-item" :class="{ 'cart-item--short': shortSecured || line.shortOfStock }">
        <MvCheckbox
            class="cart-item__check"
            :model-value="checked"
            @update:model-value="(value: boolean) => emit('update:checked', value)"
        />

        <div class="cart-item__img">
            <img
                v-if="line.featuredAsset"
                :src="assetUrl(line.featuredAsset.preview, 'thumb')"
                :alt="line.productVariant.product.name"
                loading="lazy"
            />
            <IconPackage v-else :size="32" stroke-width="1.6" aria-hidden="true" />
        </div>

        <div class="cart-item__info">
            <RouterLink
                :to="`/product/${line.productVariant.product.slug}`"
                class="cart-item__name"
            >
                {{ line.productVariant.product.name }}
            </RouterLink>
            <div class="cart-item__meta">
                <span>{{ t('cartItem.sku', { sku: line.productVariant.sku }) }}</span>
                <span v-if="brand">{{ brand }}</span>
                <span v-if="totalWeightKg != null">{{
                    t('units.kg', { value: formatNumber(totalWeightKg) })
                }}</span>
                <span v-if="packInfo">{{ t('cartItem.pack', { n: packInfo.baseQty }) }}</span>
            </div>
            <div class="cart-item__pills">
                <MvStockBadge :variant="stockVariant" :labels="labels.stock" />
                <MvStatusBadge
                    v-if="line.productVariant.availableForOrder === false"
                    variant="danger"
                >
                    {{ t('cart.unavailable') }}
                </MvStatusBadge>
            </div>
            <CartNextBenefit :line-id="line.id" :sales-unit="salesUnit" />
            <div class="cart-item__links">
                <MvFavoriteButton :is-favorited="isFavorited" @toggle="toggleFavorite" />
                <MvTooltip placement="bottom">
                    <template #trigger>
                        <MvButton variant="subtle" size="sm">{{ t('cartItem.analogs') }}</MvButton>
                    </template>
                    {{ t('cartItem.analogsSoon') }}
                </MvTooltip>
            </div>
        </div>

        <div class="cart-item__unit">
            <MvTooltip v-if="discountPercent && discountReason" placement="bottom">
                <template #trigger>
                    <button type="button" class="cart-item__price-trigger">
                        <CartLinePrice
                            :line="line"
                            :currency="line.productVariant.currencyCode"
                            kind="unit"
                            :unit-factor="salesUnit?.ratio ?? 1"
                        />
                    </button>
                </template>
                <div>{{ discountReason }}</div>
            </MvTooltip>
            <CartLinePrice
                v-else
                :line="line"
                :currency="line.productVariant.currencyCode"
                kind="unit"
                :unit-factor="salesUnit?.ratio ?? 1"
            />
            <LinePriceExplanation :variant-id="line.productVariant.id" />
        </div>

        <div class="cart-item__qty">
            <div v-if="confirmingRemove" class="cart-item__remove-confirm">
                <span>{{ t('cartItem.remove') }}</span>
                <MvButton
                    class="cart-item__remove-confirm-yes"
                    variant="danger"
                    size="sm"
                    @click="confirmRemove"
                    >{{ t('common.yes') }}</MvButton
                >
                <MvButton
                    class="cart-item__remove-confirm-no"
                    variant="secondary"
                    size="sm"
                    @click="cancelRemove"
                    >{{ t('common.no') }}</MvButton
                >
            </div>
            <div v-else class="cart-item__qty-row">
                <MvQtyStepper
                    editable
                    :model-value="stepperQty"
                    :min="0"
                    :step="salesUnit?.packStep ?? 1"
                    :labels="labels.stepper"
                    @update:model-value="onQtyChange"
                />
                <ShortOfStockMark v-if="shortSecured || line.shortOfStock" :text="shortHint" />
            </div>
            <div v-if="salesUnit && !confirmingRemove" class="cart-item__qty-note">
                {{ t('cartItem.packTotal', { unit: salesUnit.name, n: line.quantity }) }}
            </div>
        </div>

        <div class="cart-item__total">
            <CartLinePrice :line="line" :currency="line.productVariant.currencyCode" kind="total" />
        </div>
    </article>
</template>

<style scoped>
.cart-item--short {
    box-shadow: inset 3px 0 0 var(--app-warn-fg);
}
.cart-item__qty-row {
    display: flex;
    align-items: center;
    gap: 6px;
}
.cart-item {
    display: grid;
    grid-template-columns: 28px 96px minmax(0, 1fr) 112px 150px 120px;
    gap: 14px;
    align-items: center;
    padding: 18px 0;
    border-bottom: 1px solid var(--app-nav-border);
}
.cart-item__qty-note {
    margin-top: 4px;
    font-size: 12px;
    color: var(--app-nav-label);
}
.cart-item:last-child {
    border-bottom: none;
}

.cart-item__check {
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--app-nav-accent-soft);
}

.cart-item__img {
    width: 96px;
    height: 96px;
    border-radius: 18px;
    background: linear-gradient(145deg, var(--el-bg-color-page), var(--app-fill-soft));
    border: 1px solid var(--app-nav-border);
    display: grid;
    place-items: center;
    color: var(--app-text-faint);
    overflow: hidden;
}
.cart-item__img img {
    width: 100%;
    height: 100%;
    object-fit: contain;
    border-radius: 18px;
}

.cart-item__info {
    min-width: 0;
}

.cart-item__name {
    display: block;
    font-size: 15px;
    font-weight: 850;
    line-height: 1.35;
    color: var(--app-nav-text-strong);
    text-decoration: none;
    margin-bottom: 8px;
    overflow: hidden;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
}
.cart-item__name:hover {
    color: var(--app-nav-accent-soft);
}

.cart-item__meta {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 8px;
    color: var(--app-nav-label);
    font-size: 12px;
    font-weight: 800;
}

.cart-item__pills {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-bottom: 8px;
}

.cart-item__links {
    display: flex;
    align-items: center;
    gap: 12px;
}

.cart-item__unit,
.cart-item__total {
    white-space: nowrap;
}
.cart-item__unit :deep(.why-price) {
    margin-left: 0;
    text-align: left;
}
.cart-item__price-trigger {
    border: none;
    background: transparent;
    padding: 0;
    margin: 0;
    cursor: pointer;
    text-align: left;
    font-family: inherit;
    display: inline-flex;
}

.cart-item__remove-confirm {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    font-weight: 800;
    color: var(--app-nav-label);
}
@media (max-width: 900px) {
    .cart-item {
        grid-template-columns: 28px 72px minmax(0, 1fr) auto;
        row-gap: 10px;
    }
    .cart-item__img {
        width: 72px;
        height: 72px;
    }
    .cart-item__info {
        grid-column: 3 / -1;
    }
    .cart-item__unit {
        grid-column: 3;
        grid-row: 2;
    }
    .cart-item__total {
        grid-column: 4;
        grid-row: 2;
    }
    .cart-item__qty {
        grid-column: 1 / -1;
    }
}

@media (max-width: 600px) {
    .cart-item__unit {
        grid-column: 3 / -1;
    }
    .cart-item__total {
        grid-column: 3 / -1;
        grid-row: 3;
    }
    .cart-item__qty {
        grid-row: 4;
    }
}
</style>
