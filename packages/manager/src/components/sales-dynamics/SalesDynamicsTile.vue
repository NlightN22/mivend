<script setup lang="ts">
import { useI18n } from 'vue-i18n';
import { changeParts } from '../../api/salesDynamics';
import { formatPercent } from '../../i18n/format';
import type { SalesDynamicsCard } from '../../api/salesDynamics';

type Tile = NonNullable<SalesDynamicsCard['currencies'][number]['tile']>;

defineProps<{ currency: string; tile: Tile; format: (value: number) => string }>();
const { t } = useI18n();

function percentText(percent: number | null): string {
    return percent === null
        ? t('salesDynamics.noBase')
        : `${percent > 0 ? '+' : ''}${formatPercent(percent)} %`;
}
</script>

<template>
    <div class="sd-tile" data-testid="sales-dynamics-tile">
        <p class="sd-tile__amount">{{ format(Number(tile.amount)) }} {{ currency }}</p>
        <dl class="sd-tile__changes">
            <div v-for="key in ['previous', 'yearAgo'] as const" :key="key" class="sd-tile__change">
                <dt>{{ t(`salesDynamics.${key}`) }}</dt>
                <dd>
                    <span>{{ format(changeParts(tile[key]).delta) }}</span>
                    <span class="sd-tile__percent">{{
                        percentText(changeParts(tile[key]).percent)
                    }}</span>
                </dd>
            </div>
        </dl>
    </div>
</template>

<style scoped>
.sd-tile__amount {
    margin: 0;
    color: var(--app-text-deep);
    font-size: 24px;
    font-weight: 600;
}
.sd-tile__changes {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(0, 1fr));
    gap: 8px 24px;
    margin: 8px 0 0;
}
.sd-tile__change dt {
    color: var(--app-text-grey);
    font-size: 13px;
}
.sd-tile__change dd {
    display: flex;
    gap: 8px;
    margin: 0;
    color: var(--app-text-body2);
}
.sd-tile__percent {
    color: var(--app-text-grey);
}
</style>
