<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { MvNotice, MvSkeleton, MvTrendChart } from '@mivend/ui-kit';
import type { SalesDynamicsCard } from '../../api/salesDynamics';
import { moneyTag } from '../../i18n/format';
import SalesDynamicsTile from './SalesDynamicsTile.vue';

const props = defineProps<{ card: SalesDynamicsCard | null; loading: boolean; failed: boolean }>();
const { t } = useI18n();

const compact = (value: number): string =>
    new Intl.NumberFormat(moneyTag(), { notation: 'compact', maximumFractionDigits: 1 }).format(
        value,
    );
const whole = (value: number): string =>
    new Intl.NumberFormat(moneyTag(), { maximumFractionDigits: 0 }).format(value);
const monthLabels = computed(() =>
    (props.card?.months ?? []).map(m =>
        new Intl.DateTimeFormat(moneyTag(), {
            month: 'short',
            year: '2-digit',
            timeZone: 'UTC',
        }).format(new Date(`${m}T00:00:00Z`)),
    ),
);
const stateKey = computed(() => {
    const state = props.card?.state;
    return state && state !== 'OK' ? `salesDynamics.state.${state}` : null;
});
</script>

<template>
    <MvSkeleton v-if="loading && !card" height="160px" />
    <MvNotice v-else-if="failed" variant="warning">{{
        t('salesDynamics.state.UNAVAILABLE')
    }}</MvNotice>
    <template v-else-if="card">
        <MvNotice v-if="stateKey" variant="warning">{{ t(stateKey) }}</MvNotice>
        <template v-else>
            <MvNotice v-if="card.partiallyVisible" variant="info">
                {{ t('salesDynamics.partial') }}
            </MvNotice>
            <p v-if="card.currencies.length === 0" class="sd-empty">
                {{ t('salesDynamics.empty') }}
            </p>
            <section v-for="c in card.currencies" :key="c.currency" class="sd-currency">
                <SalesDynamicsTile
                    v-if="c.tile"
                    :currency="c.currency"
                    :tile="c.tile"
                    :format="whole"
                />
                <h4 class="sd-currency__title">
                    {{ t('salesDynamics.chartTitle', { currency: c.currency }) }}
                </h4>
                <MvTrendChart
                    :categories="monthLabels"
                    :series="
                        c.series.map(s => ({
                            key: s.key,
                            label: s.label,
                            values: s.values.map(Number),
                        }))
                    "
                    :label="t('salesDynamics.chartLabel', { currency: c.currency })"
                    :empty-label="t('salesDynamics.empty')"
                    :format-value="compact"
                />
            </section>
            <p v-if="card.unresolvedCurrencies.length" class="sd-note">
                {{
                    t('salesDynamics.unresolved', {
                        list: card.unresolvedCurrencies.join(', '),
                    })
                }}
            </p>
            <p class="sd-note">
                {{
                    t(
                        card.lineBasis
                            ? 'salesDynamics.captionLines'
                            : 'salesDynamics.captionDocuments',
                    )
                }}
            </p>
        </template>
    </template>
</template>

<style scoped>
.sd-currency {
    margin-top: 12px;
}
.sd-currency + .sd-currency {
    margin-top: 24px;
}
.sd-currency__title {
    margin: 16px 0 8px;
    color: var(--app-text-body2);
    font-size: 14px;
    font-weight: 600;
}
.sd-note,
.sd-empty {
    margin: 8px 0 0;
    color: var(--app-text-grey);
    font-size: 13px;
}
</style>
