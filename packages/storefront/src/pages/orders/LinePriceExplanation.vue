<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvPopover, formatDocumentNumber } from '@mivend/ui-kit';
import { explanationText } from './priceExplanationText';
import { usePriceExplanation } from './usePriceExplanation';

const props = defineProps<{ orderLineId?: string; variantId?: string }>();
const { t } = useI18n();
const open = ref(false);
const { explanation, loading, failed, load } = usePriceExplanation(() =>
    props.variantId ? { variantId: props.variantId } : { orderLineId: props.orderLineId ?? '' },
);

const sentence = computed(() => {
    if (!explanation.value) return '';
    const { key, params } = explanationText(explanation.value, number =>
        t('commercialTerms.untitled', { number: formatDocumentNumber(number) }),
    );
    return t(key, params);
});

watch(open, isOpen => {
    if (isOpen) void load();
});
</script>

<template>
    <MvPopover v-model:open="open" :width="300" placement="bottom-end">
        <template #trigger>
            <button type="button" class="why-price" data-testid="why-price">
                {{ t('orders.explain.link') }}
            </button>
        </template>
        <div class="why-price__panel" data-testid="why-price-panel">
            <template v-if="loading">{{ t('common.loading') }}</template>
            <template v-else-if="failed">{{ t('orders.explain.failed') }}</template>
            <template v-else-if="!explanation">{{ t('orders.explain.none') }}</template>
            <template v-else>{{ sentence }}</template>
        </div>
    </MvPopover>
</template>

<style scoped>
.why-price {
    display: block;
    margin: 2px 0 0 auto;
    max-width: 5.5em;
    text-align: right;
    white-space: normal;
    padding: 0;
    border: 0;
    background: none;
    color: var(--app-nav-label);
    font: inherit;
    font-size: 12px;
    text-decoration: underline dotted;
    cursor: pointer;
}

.why-price:hover,
.why-price:focus-visible {
    color: var(--app-text-deep);
}

.why-price__panel {
    font-size: 13px;
    line-height: 1.45;
    overflow-wrap: anywhere;
}
</style>
