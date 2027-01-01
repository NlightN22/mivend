<script setup lang="ts">
export interface TooltipRow {
    key: string;
    label: string;
    color: string;
    text: string;
}

defineProps<{ title: string; rows: TooltipRow[]; left: number; flip: boolean }>();
</script>

<template>
    <div
        class="mv-trend-tooltip"
        :class="{ 'mv-trend-tooltip--flip': flip }"
        :style="{ left: `${left}%` }"
        aria-hidden="true"
    >
        <strong>{{ title }}</strong>
        <div v-for="row in rows" :key="row.key" class="mv-trend-tooltip__row">
            <span class="mv-trend-tooltip__dot" :style="{ backgroundColor: row.color }" />
            <span>{{ row.label }}</span>
            <span class="mv-trend-tooltip__value">{{ row.text }}</span>
        </div>
    </div>
</template>

<style scoped>
.mv-trend-tooltip {
    position: absolute;
    top: 0;
    z-index: 1;
    min-width: 160px;
    padding: 6px 8px;
    border-radius: 6px;
    background: var(--app-surface);
    box-shadow: 0 2px 8px var(--app-chart-grid);
    color: var(--app-text-body2);
    font-size: 12px;
    transform: translateX(8px);
    pointer-events: none;
}
.mv-trend-tooltip--flip {
    transform: translateX(calc(-100% - 8px));
}
.mv-trend-tooltip__row {
    display: flex;
    gap: 6px;
    align-items: center;
}
.mv-trend-tooltip__dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
}
.mv-trend-tooltip__value {
    margin-left: auto;
    padding-left: 12px;
    font-weight: 600;
}
</style>
