<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, useId } from 'vue';
import {
    bandX,
    barRects,
    categoryAt,
    dotPoints,
    chartRange,
    linePath,
    scaleY,
    ticks,
    type ChartBox,
    type ChartSeries,
    type TrendChartLine,
} from './chartGeometry';
import MvTrendChartLegend, { type LegendItem } from './MvTrendChartLegend.vue';
import MvTrendChartPatterns from './MvTrendChartPatterns.vue';
import MvTrendChartTable from './MvTrendChartTable.vue';
import MvTrendChartTooltip from './MvTrendChartTooltip.vue';

const props = withDefaults(
    defineProps<{
        categories: string[];
        series: ChartSeries[];
        kind?: 'bar' | 'line';
        label: string;
        emptyLabel: string;
        formatValue?: (value: number) => string;
        formatTooltip?: (value: number) => string;
        height?: number;
        comparison?: TrendChartLine;
        trend?: TrendChartLine;
    }>(),
    { kind: 'bar', formatValue: (value: number) => String(value), height: 180 },
);

const figure = ref<HTMLElement | null>(null);
const width = ref(600);
let observer: ResizeObserver | undefined;
onMounted(() => {
    if (!figure.value || typeof ResizeObserver === 'undefined') return;
    observer = new ResizeObserver(([entry]) => {
        if (entry && entry.contentRect.width > 0) width.value = Math.round(entry.contentRect.width);
    });
    observer.observe(figure.value);
});
onBeforeUnmount(() => observer?.disconnect());

const box = computed<ChartBox>(() => ({
    width: width.value,
    height: props.height,
    left: 52,
    right: 8,
    top: 8,
    bottom: 22,
}));
const everySeries = computed(() => [
    ...props.series,
    ...(props.comparison ? [props.comparison] : []),
    ...(props.trend ? [props.trend] : []),
]);
const range = computed(() => chartRange(everySeries.value));
const empty = computed(() => props.series.every(s => s.values.every(v => v === null)));
const gridLines = computed(() =>
    ticks(range.value, 2).map(value => ({ value, y: scaleY(value, range.value, box.value) })),
);
const barWidth = computed(() => {
    const band = (box.value.width - box.value.left - box.value.right) / props.categories.length;
    return Math.max(2, (band * 0.7) / Math.max(props.series.length, 1));
});
const labelStep = computed(() => Math.ceil(props.categories.length / Math.floor(width.value / 56)));
const colorOf = (index: number): string => `var(--app-chart-${(index % 6) + 1})`;
const COMPARISON_COLOR = 'var(--app-chart-6)';
const TREND_COLOR = 'var(--app-chart-3)';
const uid = useId();
const hatchOf = (index: number): number | null => (index >= 2 ? (index - 2) % 4 : null);
const patternId = (index: number): string => `mv-hatch-${uid}-${index}`;
const barFill = (index: number): string =>
    hatchOf(index) === null ? colorOf(index) : `url(#${patternId(index)})`;
const patterns = computed(() =>
    props.kind === 'bar'
        ? props.series.flatMap((_, i) => {
              const hatch = hatchOf(i);
              return hatch === null ? [] : [{ id: patternId(i), hatch, color: colorOf(i) }];
          })
        : [],
);
const entries = computed(() => [
    ...props.series.map((s, i) => ({
        key: s.key,
        label: s.label,
        values: s.values,
        color: colorOf(i),
        shape: props.kind === 'bar' ? ('bar' as const) : ('line' as const),
        hatch: props.kind === 'bar' ? hatchOf(i) : null,
    })),
    ...(props.comparison
        ? [
              {
                  key: 'comparison',
                  ...props.comparison,
                  color: COMPARISON_COLOR,
                  shape: 'line' as const,
                  hatch: null,
              },
          ]
        : []),
    ...(props.trend
        ? [
              {
                  key: 'trend',
                  ...props.trend,
                  color: TREND_COLOR,
                  shape: 'dashed' as const,
                  hatch: null,
              },
          ]
        : []),
]);
const hovered = ref<number | null>(null);
function hover(event: PointerEvent): void {
    const rect = (event.currentTarget as SVGElement).getBoundingClientRect();
    const x = (event.clientX - rect.left) * (box.value.width / (rect.width || box.value.width));
    hovered.value = categoryAt(x, props.categories.length, box.value);
}
const tooltip = computed(() => {
    const i = hovered.value;
    if (i === null) return null;
    const format = props.formatTooltip ?? props.formatValue;
    const x = bandX(i, props.categories.length, box.value);
    return {
        title: props.categories[i],
        x,
        flip: x > box.value.width / 2,
        rows: entries.value.flatMap(e => {
            const value = e.values[i];
            return value === null || value === undefined
                ? []
                : [{ key: e.key, label: e.label, color: e.color, text: format(value) }];
        }),
    };
});

const bars = (series: ChartSeries, index: number): ReturnType<typeof barRects> =>
    barRects(
        series,
        index,
        props.series.length,
        barWidth.value,
        props.categories.length,
        range.value,
        box.value,
    );
const dots = (series: ChartSeries): ReturnType<typeof dotPoints> =>
    dotPoints(series, props.categories.length, range.value, box.value);
</script>

<template>
    <figure ref="figure" class="mv-trend-chart">
        <p v-if="empty" class="mv-trend-chart__empty">{{ emptyLabel }}</p>
        <template v-else>
            <svg
                class="mv-trend-chart__svg"
                :viewBox="`0 0 ${box.width} ${box.height}`"
                :height="box.height"
                role="img"
                :aria-label="label"
                @pointermove="hover"
                @pointerleave="hovered = null"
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
                <line
                    v-if="tooltip"
                    class="mv-trend-chart__guide"
                    :x1="tooltip.x"
                    :x2="tooltip.x"
                    :y1="box.top"
                    :y2="box.height - box.bottom"
                />
                <template v-if="kind === 'bar'">
                    <MvTrendChartPatterns :patterns="patterns" />
                    <g v-for="(s, si) in series" :key="s.key" :fill="barFill(si)">
                        <rect
                            v-for="(bar, bi) in bars(s, si)"
                            :key="bi"
                            :x="bar.x"
                            :y="bar.y"
                            :width="barWidth"
                            :height="bar.h"
                            rx="2"
                        />
                    </g>
                </template>
                <template v-else>
                    <g v-for="(s, si) in series" :key="s.key" :fill="colorOf(si)">
                        <circle v-for="dot in dots(s)" :key="dot.x" :cx="dot.x" :cy="dot.y" r="3" />
                    </g>
                    <path
                        v-for="(s, si) in series"
                        :key="s.key"
                        class="mv-trend-chart__line"
                        :d="linePath(s.values, range, box)"
                        :stroke="colorOf(si)"
                    />
                </template>
                <path
                    v-if="comparison"
                    class="mv-trend-chart__overlay mv-trend-chart__overlay--comparison"
                    :d="linePath(comparison.values, range, box)"
                    :stroke="COMPARISON_COLOR"
                />
                <path
                    v-if="trend"
                    class="mv-trend-chart__overlay mv-trend-chart__overlay--trend"
                    :d="linePath(trend.values, range, box)"
                    :stroke="TREND_COLOR"
                />
                <text
                    v-for="(category, i) in categories"
                    v-show="i % labelStep === 0"
                    :key="category + i"
                    class="mv-trend-chart__axis"
                    :x="bandX(i, categories.length, box)"
                    :y="box.height - 6"
                    text-anchor="middle"
                >
                    {{ category }}
                </text>
            </svg>
            <MvTrendChartTooltip
                v-if="tooltip"
                :title="tooltip.title"
                :rows="tooltip.rows"
                :left="(tooltip.x / box.width) * 100"
                :flip="tooltip.flip"
            />
            <MvTrendChartLegend v-if="entries.length > 1" :items="entries" />
            <MvTrendChartTable
                :label="label"
                :categories="categories"
                :columns="entries"
                :format-value="formatValue"
            />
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
}
.mv-trend-chart__grid,
.mv-trend-chart__guide {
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
.mv-trend-chart__overlay {
    fill: none;
    stroke-width: 1.5;
    stroke-linejoin: round;
    pointer-events: none;
}
.mv-trend-chart__overlay--trend {
    stroke-width: 2;
    stroke-dasharray: 5 3;
}
.mv-trend-chart__empty {
    margin: 0;
    color: var(--app-text-grey);
}
</style>
