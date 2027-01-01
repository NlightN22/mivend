<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvSkeleton } from '@mivend/ui-kit';
import type { SalesConcentration } from '../../api/salesConcentration';
import ConcentrationCurrency from './ConcentrationCurrency.vue';

const props = defineProps<{
    card: SalesConcentration | null;
    loading: boolean;
    failed: boolean;
}>();
const { t } = useI18n();

const stateKey = computed(() => {
    const state = props.card?.state;
    return state && state !== 'OK' ? `salesConcentration.state.${state}` : null;
});
</script>

<template>
    <MvSkeleton v-if="loading && !card" height="160px" />
    <MvNotice v-else-if="failed" variant="warning">{{
        t('salesConcentration.state.UNAVAILABLE')
    }}</MvNotice>
    <template v-else-if="card">
        <MvNotice v-if="stateKey" variant="warning">{{ t(stateKey) }}</MvNotice>
        <template v-else>
            <p class="sc-thresholds" data-testid="concentration-thresholds">
                {{
                    t('salesConcentration.thresholds', {
                        a: card.classAPercent,
                        b: card.classBPercent,
                    })
                }}
            </p>
            <p v-if="card.currencies.length === 0" class="sc-empty">
                {{ t('salesConcentration.empty') }}
            </p>
            <ConcentrationCurrency v-for="c in card.currencies" :key="c.currency" :currency="c" />
            <p v-if="card.unresolvedCurrencies.length" class="sc-empty">
                {{
                    t('salesConcentration.unresolved', {
                        list: card.unresolvedCurrencies.join(', '),
                    })
                }}
            </p>
            <p class="sc-empty">{{ t('salesConcentration.caption') }}</p>
        </template>
    </template>
</template>

<style scoped>
.sc-thresholds,
.sc-empty {
    margin: 0 0 8px;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
