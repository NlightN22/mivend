<script setup lang="ts">
import { computed } from 'vue';
import { useI18n } from 'vue-i18n';
import { formatDecimal } from '../contractFormat';

interface Month {
    month: string;
    amount: number;
}

const props = defineProps<{ series: readonly Month[] | null; currency: string }>();
const { t, locale } = useI18n();

const shortMonth = (month: string): string =>
    new Intl.DateTimeFormat(locale.value, { month: 'short', timeZone: 'UTC' }).format(
        new Date(`${month}T00:00:00Z`),
    );
const longMonth = (month: string): string =>
    new Intl.DateTimeFormat(locale.value, {
        month: 'long',
        year: 'numeric',
        timeZone: 'UTC',
    }).format(new Date(`${month}T00:00:00Z`));

const bars = computed(() => {
    const series = props.series ?? [];
    const max = Math.max(0, ...series.map(m => m.amount));
    return series.map(m => ({
        key: m.month,
        label: shortMonth(m.month),
        text: `${longMonth(m.month)}: ${formatDecimal(String(m.amount), props.currency)}`,
        height: max > 0 ? Math.max(m.amount > 0 ? 3 : 0, (m.amount / max) * 100) : 0,
    }));
});
</script>

<template>
    <div class="series" data-testid="picture-series">
        <span class="series__label">{{ t('contracts.limit.picture.series') }}</span>
        <p v-if="!series" class="series__empty" data-testid="picture-series-empty">
            {{ t('contracts.limit.picture.seriesUnavailable') }}
        </p>
        <template v-else>
            <ul class="series__bars" role="img" :aria-label="t('contracts.limit.picture.series')">
                <li v-for="bar in bars" :key="bar.key" class="series__bar" :title="bar.text">
                    <span class="series__column">
                        <span class="series__fill" :style="{ height: `${bar.height}%` }" />
                    </span>
                    <span class="series__month" aria-hidden="true">{{ bar.label }}</span>
                </li>
            </ul>
            <ul class="series__text">
                <li v-for="bar in bars" :key="bar.key">{{ bar.text }}</li>
            </ul>
        </template>
    </div>
</template>

<style scoped>
.series {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin-top: 8px;
}

.series__label,
.series__empty {
    margin: 6px 0 0;
    font-size: 13px;
    color: var(--el-text-color-secondary);
}

.series__bars {
    display: grid;
    grid-template-columns: repeat(12, minmax(0, 1fr));
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
}

.series__bar {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 2px;
}

.series__column {
    display: flex;
    align-items: flex-end;
    height: 64px;
    border-radius: 4px;
    background: var(--app-nav-border-strong);
    overflow: hidden;
}

.series__fill {
    width: 100%;
    background: var(--el-color-primary);
}

.series__month {
    font-size: 11px;
    text-align: center;
    color: var(--el-text-color-secondary);
    overflow: hidden;
}

.series__text {
    position: absolute;
    width: 1px;
    height: 1px;
    margin: 0;
    padding: 0;
    overflow: hidden;
    clip: rect(0 0 0 0);
    white-space: nowrap;
}
</style>
