<script setup lang="ts">
import { computed } from 'vue';
import { useIsMobileViewport } from '../../composables/useIsMobileViewport';
import {
    bandX,
    chartRange,
    linePath,
    scaleY,
    ticks,
    type ChartBox,
    type ChartSeries,
} from './chartGeometry';

const props = withDefaults(
    defineProps<{
        categories: string[];
        series: ChartSeries[];
        kind?: 'bar' | 'line';
        label: string;
        emptyLabel: string;
        formatValue?: (value: number) => string;
        height?: number;
    }>(),
    { kind: 'bar', formatValue: (value: number) => String(value), height: 220 },
);

// A narrow drawing keeps the axis text readable when the phone scales it down.
const narrow = useIsMobileViewport(600);
const box = computed<ChartBox>(() => ({
    width: narrow.value ? 340 : 600,
    height: props.height,
    left: narrow.value ? 66 : 64,
    right: 8,
    top: 8,
    bottom: 24,
}));
const range = computed(() => chartRange(props.series));
const empty = computed(() => props.series.every(s => s.values.every(v => v === null)));
const gridLines = computed(() =>
    ticks(range.value).map(value => ({
        value,
        y: scaleY(value, range.value, box.value),
    })),
);
const zeroY = computed(() => scaleY(0, range.value, box.value));
const band = computed(
    () =>
        (box.value.width - box.value.left - box.value.right) / Math.max(props.categories.length, 1),
);
const barWidth = computed(() => Math.max(2, (band.value * 0.7) / Math.max(props.series.length, 1)));
const labelStep = computed(() => Math.ceil(props.categories.length / (narrow.value ? 4 : 8)));
const colorOf = (index: number): string => `var(--app-chart-${(index % 6) + 1})`;

function dots(series: ChartSeries): Array<{ x: number; y: number; title: string }> {
    return series.values.flatMap((value, index) =>
        value === null
            ? []
            : [
                  {
                      x: bandX(index, props.categories.length, box.value),
                      y: scaleY(value, range.value, box.value),
                      title: `${series.label}, ${props.categories[index]}: ${props.formatValue(value)}`,
                  },
              ],
    );
}

function bars(
    series: ChartSeries,
    seriesIndex: number,
): Array<{ x: number; y: number; h: number; title: string }> {
    const offset = (seriesIndex - (props.series.length - 1) / 2) * barWidth.value;
    return series.values.flatMap((value, index) => {
        if (value === null) return [];
        const y = scaleY(value, range.value, box.value);
        return [
            {
                x: bandX(index, props.categories.length, box.value) + offset - barWidth.value / 2,
                y: Math.min(y, zeroY.value),
                h: Math.abs(zeroY.value - y),
                title: `${series.label}, ${props.categories[index]}: ${props.formatValue(value)}`,
            },
        ];
    });
}
</script>

<template>
    <figure class="mv-trend-chart">
        <p v-if="empty" class="mv-trend-chart__empty">{{ emptyLabel }}</p>
        <template v-else>
            <svg
                class="mv-trend-chart__svg"
                :viewBox="`0 0 ${box.width} ${box.height}`"
                role="img"
                :aria-label="label"
            >
                <g v-for="line in gridLines" :key="line.value">
                    <line
                        class="mv-trend-chart__grid"
                        :x1="box.left"
                        :x2="box.width - box.right"
                        :y1="line.y"
                        :y2="line.y"
                    />
                    <text
                        class="mv-trend-chart__axis"
                        :x="box.left - 6"
                        :y="line.y + 4"
                        text-anchor="end"
                    >
                        {{ formatValue(line.value) }}
                    </text>
                </g>
                <template v-if="kind === 'bar'">
                    <g v-for="(s, si) in series" :key="s.key" :fill="colorOf(si)">
                        <rect
                            v-for="(bar, bi) in bars(s, si)"
                            :key="bi"
                            :x="bar.x"
                            :y="bar.y"
                            :width="barWidth"
                            :height="bar.h"
                        >
                            <title>{{ bar.title }}</title>
                        </rect>
                    </g>
                </template>
                <template v-else>
                    <g v-for="(s, si) in series" :key="s.key" :fill="colorOf(si)">
                        <circle v-for="dot in dots(s)" :key="dot.x" :cx="dot.x" :cy="dot.y" r="3">
                            <title>{{ dot.title }}</title>
                        </circle>
                    </g>
                    <path
                        v-for="(s, si) in series"
                        :key="s.key"
                        class="mv-trend-chart__line"
                        :d="linePath(s.values, range, box)"
                        :stroke="colorOf(si)"
                    />
                </template>
                <text
                    v-for="(label, i) in categories"
                    v-show="i % labelStep === 0"
                    :key="label + i"
                    class="mv-trend-chart__axis"
                    :x="bandX(i, categories.length, box)"
                    :y="box.height - 6"
                    text-anchor="middle"
                >
                    {{ label }}
                </text>
            </svg>
            <ul v-if="series.length > 1" class="mv-trend-chart__legend">
                <li v-for="(s, si) in series" :key="s.key">
                    <span class="mv-trend-chart__swatch" :style="{ background: colorOf(si) }" />
                    {{ s.label }}
                </li>
            </ul>
            <table class="mv-trend-chart__data">
                <caption>
                    {{
                        label
                    }}
                </caption>
                <thead>
                    <tr>
                        <td />
                        <th v-for="s in series" :key="s.key">{{ s.label }}</th>
                    </tr>
                </thead>
                <tbody>
                    <tr v-for="(category, i) in categories" :key="category + i">
                        <th>{{ category }}</th>
                        <td v-for="s in series" :key="s.key">
                            {{ s.values[i] === null ? '' : formatValue(s.values[i] as number) }}
                        </td>
                    </tr>
                </tbody>
            </table>
        </template>
    </figure>
</template>

<style scoped>
.mv-trend-chart {
    position: relative;
    margin: 0;
}
.mv-trend-chart__svg {
    display: block;
    width: 100%;
    height: auto;
}
.mv-trend-chart__grid {
    stroke: var(--app-chart-grid);
    stroke-width: 1;
}
.mv-trend-chart__axis {
    fill: var(--app-text-grey);
    font-size: 11px;
}
.mv-trend-chart__line {
    fill: none;
    stroke-width: 2;
}
.mv-trend-chart__legend {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    margin: 8px 0 0;
    padding: 0;
    list-style: none;
    color: var(--app-text-body3);
    font-size: 13px;
}
.mv-trend-chart__swatch {
    display: inline-block;
    width: 10px;
    height: 10px;
    margin-right: 6px;
    border-radius: 2px;
}
.mv-trend-chart__empty {
    margin: 0;
    color: var(--app-text-grey);
}
.mv-trend-chart__data {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
}
</style>
