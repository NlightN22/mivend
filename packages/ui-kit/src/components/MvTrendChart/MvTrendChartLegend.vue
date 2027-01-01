<script setup lang="ts">
export interface LegendItem {
    key: string;
    label: string;
    color: string;
    shape: 'bar' | 'line' | 'dashed';
    hatch: number | null;
}

defineProps<{ items: LegendItem[] }>();
</script>

<template>
    <ul class="mv-trend-legend">
        <li v-for="item in items" :key="item.key">
            <span
                class="mv-trend-legend__swatch"
                :class="[
                    `mv-trend-legend__swatch--${item.shape}`,
                    item.hatch !== null && `mv-trend-legend__swatch--hatch-${item.hatch}`,
                ]"
                :style="{ '--swatch': item.color }"
            />
            {{ item.label }}
        </li>
    </ul>
</template>

<style scoped>
.mv-trend-legend {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 16px;
    margin: 4px 0 0;
    padding: 0;
    list-style: none;
    color: var(--app-text-body3);
    font-size: 12px;
}
.mv-trend-legend__swatch {
    display: inline-block;
    margin-right: 6px;
    vertical-align: middle;
}
.mv-trend-legend__swatch--bar {
    width: 10px;
    height: 10px;
    border-radius: 2px;
    background-color: var(--swatch);
}
.mv-trend-legend__swatch--line {
    width: 16px;
    border-top: 2px solid var(--swatch);
}
.mv-trend-legend__swatch--dashed {
    width: 16px;
    border-top: 2px dashed var(--swatch);
}
.mv-trend-legend__swatch--hatch-0 {
    background-image: repeating-linear-gradient(
        45deg,
        transparent 0 2px,
        var(--app-surface) 2px 3px
    );
}
.mv-trend-legend__swatch--hatch-1 {
    background-image: repeating-linear-gradient(
        90deg,
        transparent 0 2px,
        var(--app-surface) 2px 3px
    );
}
.mv-trend-legend__swatch--hatch-2 {
    background-image: radial-gradient(var(--app-surface) 1px, transparent 1.5px);
    background-size: 4px 4px;
}
.mv-trend-legend__swatch--hatch-3 {
    background-image: repeating-linear-gradient(
        0deg,
        transparent 0 2px,
        var(--app-surface) 2px 3px
    );
}
</style>
