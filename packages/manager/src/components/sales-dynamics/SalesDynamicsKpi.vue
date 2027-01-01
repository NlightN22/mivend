<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { changeParts } from '../../api/salesDynamics';
import { formatMoney, formatPercent, moneyTag } from '../../i18n/format';
import type { SalesDynamicsCard } from '../../api/salesDynamics';

type Tile = NonNullable<SalesDynamicsCard['currencies'][number]['tile']>;
type Change = Tile['previous'];

const props = defineProps<{ currency: string; tile: Tile; month: string }>();
const { t } = useI18n();

const money = (value: number, signed = false): string =>
    formatMoney(value * 100, props.currency, {
        maximumFractionDigits: 0,
        signDisplay: signed ? 'exceptZero' : 'auto',
    });
const tone = (value: number): string =>
    value > 0 ? 'sd-kpi--up' : value < 0 ? 'sd-kpi--down' : 'sd-kpi--flat';
const percentText = (percent: number): string =>
    `${percent > 0 ? '+' : ''}${formatPercent(Math.round(percent))} %`;

const badge = computed(() => {
    const { percent } = changeParts(props.tile.previous);
    return percent === null ? null : { text: percentText(percent), tone: tone(percent) };
});
const blocks = computed(() =>
    (['previous', 'yearAgo'] as const).map(key => {
        const change: Change = props.tile[key];
        const { delta, percent } = changeParts(change);
        const days = key === 'previous' ? props.tile.previousDays : props.tile.yearAgoDays;
        return {
            key,
            days,
            fresh: percent === null,
            text: percent === null ? '' : `${money(delta, true)} · ${percentText(percent)}`,
            tone: tone(delta),
        };
    }),
);
const noData = computed(() => props.tile.windowDays === 0);
const windowText = computed(() => {
    const days = props.tile.windowDays;
    if (!days) return null;
    const date = new Date(`${props.month.slice(0, 7)}-${String(days).padStart(2, '0')}T00:00:00Z`);
    const parts = new Intl.DateTimeFormat(moneyTag(), {
        day: 'numeric',
        month: t('salesDynamics.monthStyle') as 'long' | 'short',
        timeZone: 'UTC',
    }).formatToParts(date);
    const month = parts.find(p => p.type === 'month')?.value ?? '';
    return t('salesDynamics.windowDays', { n: days, month });
});
</script>

<template>
    <p v-if="noData" class="sd-kpi__nodata" data-testid="sales-dynamics-tile">
        {{ t('salesDynamics.noDataYet') }}
    </p>
    <div v-else class="sd-kpi" data-testid="sales-dynamics-tile">
        <div class="sd-kpi__main">
            <strong class="sd-kpi__amount">{{ money(Number(tile.amount)) }}</strong>
            <span class="sd-kpi__caption">{{ t('salesDynamics.current') }}</span>
            <span v-if="windowText" class="sd-kpi__caption" data-testid="sales-dynamics-window">{{
                windowText
            }}</span>
        </div>
        <span
            v-if="badge"
            class="sd-kpi__badge"
            :class="badge.tone"
            data-testid="sales-dynamics-badge"
        >
            {{ badge.text }}
        </span>
        <span v-else class="sd-kpi__badge sd-kpi--flat" data-testid="sales-dynamics-badge">
            {{ t('salesDynamics.newTurnover') }}
        </span>
        <dl class="sd-kpi__deltas">
            <div v-for="block in blocks" :key="block.key" class="sd-kpi__delta">
                <dt>{{ t(`salesDynamics.${block.key}`) }}</dt>
                <dd :class="block.fresh ? 'sd-kpi--flat' : block.tone">
                    {{ block.fresh ? t('salesDynamics.newTurnover') : block.text }}
                </dd>
                <dd v-if="block.days" class="sd-kpi__cap" data-testid="sales-dynamics-capped">
                    {{ t('salesDynamics.cappedDays', { n: block.days }) }}
                </dd>
            </div>
        </dl>
    </div>
</template>

<style scoped>
.sd-kpi {
    display: flex;
    flex-wrap: wrap;
    gap: 12px 20px;
    align-items: flex-start;
}
.sd-kpi__main {
    display: flex;
    flex-direction: column;
}
.sd-kpi__amount {
    color: var(--app-text-deep);
    font-size: 28px;
    line-height: 1.15;
    white-space: nowrap;
}
.sd-kpi__caption {
    color: var(--app-text-grey);
    font-size: 13px;
}
.sd-kpi__badge {
    margin-top: 6px;
    padding: 2px 10px;
    border-radius: 8px;
    font-size: 14px;
    font-weight: 600;
    white-space: nowrap;
}
.sd-kpi__deltas {
    display: flex;
    flex-wrap: wrap;
    gap: 8px 24px;
    margin: 0;
}
.sd-kpi__delta {
    display: flex;
    flex-direction: column;
    min-width: 0;
}
.sd-kpi__delta dt {
    color: var(--app-text-grey);
    font-size: 13px;
}
.sd-kpi__delta dd {
    margin: 0;
    font-size: 16px;
    font-weight: 600;
}
.sd-kpi__badge.sd-kpi--up {
    background: var(--app-ok-bg);
    color: var(--app-ok-fg);
}
.sd-kpi__badge.sd-kpi--down {
    background: var(--app-danger-bg);
    color: var(--app-danger-fg);
}
.sd-kpi__badge.sd-kpi--flat {
    background: var(--app-slate-bg);
    color: var(--app-slate-fg);
}
.sd-kpi__delta dd.sd-kpi__cap {
    color: var(--app-text-grey);
    font-size: 12px;
    font-weight: 400;
}
.sd-kpi__nodata {
    margin: 0;
    color: var(--app-text-grey);
}
dd.sd-kpi--up {
    color: var(--app-ok-fg);
}
dd.sd-kpi--down {
    color: var(--app-danger-fg);
}
dd.sd-kpi--flat {
    color: var(--app-text-body2);
}
</style>
