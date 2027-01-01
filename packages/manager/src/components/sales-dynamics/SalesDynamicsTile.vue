<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { changeParts } from '../../api/salesDynamics';
import { formatMoney, formatPercent } from '../../i18n/format';
import type { SalesDynamicsCard } from '../../api/salesDynamics';

type Tile = NonNullable<SalesDynamicsCard['currencies'][number]['tile']>;

const props = defineProps<{ currency: string; tile: Tile }>();
const { t } = useI18n();

const money = (value: number, signed = false): string =>
    formatMoney(value * 100, props.currency, {
        maximumFractionDigits: 0,
        signDisplay: signed ? 'exceptZero' : 'auto',
    });

function changeText(change: Tile['previous']): string {
    const { delta, percent } = changeParts(change);
    if (percent === null) return t('salesDynamics.noBase');
    return `${money(delta, true)} · ${percent > 0 ? '+' : ''}${formatPercent(Math.round(percent))} %`;
}
</script>

<template>
    <dl class="sd-tile" data-testid="sales-dynamics-tile">
        <div class="sd-tile__row sd-tile__row--main">
            <dt>{{ t('salesDynamics.current') }}</dt>
            <dd>{{ money(Number(tile.amount)) }}</dd>
        </div>
        <div v-for="key in ['previous', 'yearAgo'] as const" :key="key" class="sd-tile__row">
            <dt>{{ t(`salesDynamics.${key}`) }}</dt>
            <dd>{{ changeText(tile[key]) }}</dd>
        </div>
    </dl>
</template>

<style scoped>
.sd-tile {
    display: grid;
    gap: 2px;
    margin: 0;
}
.sd-tile__row {
    display: flex;
    flex-wrap: wrap;
    gap: 0 8px;
    color: var(--app-text-body2);
    font-size: 14px;
}
.sd-tile__row dt {
    color: var(--app-text-grey);
}
.sd-tile__row dd {
    margin: 0;
    font-weight: 600;
}
.sd-tile__row--main dd {
    color: var(--app-text-deep);
}
</style>
