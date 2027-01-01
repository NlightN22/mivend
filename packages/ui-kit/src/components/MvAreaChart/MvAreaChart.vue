<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import {
    areaPath,
    bandX,
    categoryAt,
    chartRange,
    lastIndexOf,
    linePath,
    scaleY,
    ticks,
    type ChartBox,
    type ChartSeries,
    type TrendChartLine,
} from './chartGeometry';
import MvAreaChartLegend from './MvAreaChartLegend.vue';
import MvAreaChartTable from './MvAreaChartTable.vue';
import MvAreaChartTooltip from './MvAreaChartTooltip.vue';
import { useElementWidth } from './useElementWidth';

const props = withDefaults(
    defineProps<{
        categories: string[];
        // Full title per category for the tooltip (for example month and year); defaults to the category.
        titles?: string[];
        series: ChartSeries[];
        comparison?: TrendChartLine;
        label: string;
        emptyLabel: string;
        formatValue?: (value: number) => string;
        formatTooltip?: (value: number) => string;
        height?: number;
    }>(),
    { formatValue: (value: number) => String(value), height: 220 },
);

const figure = ref<HTMLElement | null>(null);
const { width } = useElementWidth(figure);

const box = computed<ChartBox>(() => ({
    width: width.value,
    height: props.height,
    left: 8,
    right: 52,
    top: 10,
    bottom: 24,
}));
const everySeries = computed(() => [...props.series, ...(props.comparison ? [props.comparison] : [])]);
const range = computed(() => chartRange(everySeries.value));
const empty = computed(() => props.series.every(s => s.values.every(v => v === null)));
const gridLines = computed(() =>
    ticks(range.value, 4).map(value => ({ value, y: scaleY(value, range.value, box.value) })),
);
const labelStep = computed(() =>
    Math.max(1, Math.ceil(props.categories.length / Math.floor(width.value / 48))),
);
const colorOf = (index: number): string => `var(--app-chart-${(index % 5) + 1})`;
const COMPARISON_COLOR = 'var(--app-chart-6)';
const uid = useId();
const gradientId = (index: number): string => `mv-area-fill-${uid}-${index}`;

const entries = computed(() => [
    ...props.series.map((s, i) => ({
        key: s.key,
        label: s.label,
        legend: s.legendLabel ?? s.label,
        values: s.values,
        color: colorOf(i),
    })),
    ...(props.comparison
        ? [
              {
                  key: 'comparison',
                  label: props.comparison.label,
                  legend: props.comparison.legendLabel ?? props.comparison.label,
                  values: props.comparison.values,
                  color: COMPARISON_COLOR,
              },
          ]
        : []),
]);
const legendItems = computed(() =>
    entries.value.map(e => ({ key: e.key, label: e.legend, color: e.color })),
);

const pointer = ref<number | null>(null);
const focused = ref<number | null>(null);
const activeIndex = computed(
    () => pointer.value ?? focused.value ?? lastIndexOf(props.series[0]?.values ?? []),
);
const showTooltip = computed(() => pointer.value !== null || focused.value !== null);
function hover(event: PointerEvent): void {
    const rect = (event.currentTarget as SVGElement).getBoundingClientRect();
    const x = (event.clientX - rect.left) * (box.value.width / (rect.width || box.value.width));
    pointer.value = categoryAt(x, props.categories.length, box.value);
}
function onKey(event: KeyboardEvent): void {
    const last = props.categories.length - 1;
    const now = focused.value ?? lastIndexOf(props.series[0]?.values ?? []) ?? 0;
    const next: Record<string, number> = {
        ArrowLeft: Math.max(0, now - 1),
        ArrowRight: Math.min(last, now + 1),
        Home: 0,
        End: last,
    };
    if (event.key === 'Escape') focused.value = null;
    else if (event.key in next) focused.value = next[event.key];
    else return;
    event.preventDefault();
}
const tooltip = computed(() => {
    const i = activeIndex.value;
    if (i === null) return null;
    const format = props.formatTooltip ?? props.formatValue;
    const x = bandX(i, props.categories.length, box.value);
    return {
        title: props.titles?.[i] ?? props.categories[i],
        x,
        flip: x > (box.value.width - box.value.right) / 2,
        rows: entries.value.flatMap(e => {
            const value = e.values[i];
            if (value === null || value === undefined) return [];
            const label =
                e.key === 'comparison' ? (props.comparison?.pointLabels?.[i] ?? e.label) : e.label;
            return [{ key: e.key, label, color: e.color, text: format(value) }];
        }),
    };
});
const marker = computed(() => {
    const i = activeIndex.value;
    const value = i === null ? null : (props.series[0]?.values[i] ?? null);
    if (i === null || value === null) return null;
    return {
        x: bandX(i, props.categories.length, box.value),
        y: scaleY(value, range.value, box.value),
    };
});
const announcement = computed(() =>
    showTooltip.value && tooltip.value
        ? `${tooltip.value.title}: ${tooltip.value.rows.map(r => `${r.label} ${r.text}`).join(', ')}`
        : '',
);
</script>

<template>
    <figure ref="figure" class="mv-area-chart">
        <p v-if="empty" class="mv-area-chart__empty">{{ emptyLabel }}</p>
        <template v-else>
            <svg
                class="mv-area-chart__svg"
                :viewBox="`0 0 ${box.width} ${box.height}`"
                :height="box.height"
                role="img"
                tabindex="0"
                :aria-label="label"
                @pointermove="hover"
                @pointerleave="pointer = null"
                @keydown="onKey"
                @blur="focused = null"
            >
                <defs>
                    <linearGradient
                        v-for="(s, si) in series"
                        :id="gradientId(si)"
                        :key="s.key"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                    >
                        <stop offset="0" :style="{ stopColor: colorOf(si), stopOpacity: 0.35 }" />
                        <stop offset="1" :style="{ stopColor: colorOf(si), stopOpacity: 0 }" />
                    </linearGradient>
                </defs>
                <g v-for="line in gridLines" :key="line.value">
                    <line
                        class="mv-area-chart__grid"
                        :x1="box.left"
                        :x2="box.width - box.right"
                        :y1="line.y"
                        :y2="line.y"
                    />
                    <text
                        class="mv-area-chart__axis"
                        :x="box.width - box.right + 8"
                        :y="line.y + 4"
                    >
                        {{ formatValue(line.value) }}
                    </text>
                </g>
                <path
                    v-for="(s, si) in series"
                    :key="`a${s.key}`"
                    :d="areaPath(s.values, range, box)"
                    :fill="`url(#${gradientId(si)})`"
                />
                <path
                    v-if="comparison"
                    class="mv-area-chart__comparison"
                    :d="linePath(comparison.values, range, box)"
                    :stroke="COMPARISON_COLOR"
                />
                <path
                    v-for="(s, si) in series"
                    :key="`l${s.key}`"
                    class="mv-area-chart__line"
                    :d="linePath(s.values, range, box)"
                    :stroke="colorOf(si)"
                />
                <template v-if="marker">
                    <line
                        class="mv-area-chart__guide"
                        :x1="marker.x"
                        :x2="marker.x"
                        :y1="marker.y"
                        :y2="box.height - box.bottom"
                    />
                    <circle class="mv-area-chart__dot" :cx="marker.x" :cy="marker.y" r="5" />
                </template>
                <text
                    v-for="(category, i) in categories"
                    v-show="i % labelStep === 0"
                    :key="category + i"
                    class="mv-area-chart__axis"
                    :x="bandX(i, categories.length, box)"
                    :y="box.height - 6"
                    text-anchor="middle"
                >
                    {{ category }}
                </text>
            </svg>
            <MvAreaChartTooltip
                v-if="tooltip && showTooltip"
                :title="tooltip.title"
                :rows="tooltip.rows"
                :left="(tooltip.x / box.width) * 100"
                :flip="tooltip.flip"
            />
            <span class="mv-area-chart__live" aria-live="polite">{{ announcement }}</span>
            <MvAreaChartLegend v-if="entries.length > 0" :items="legendItems" />
            <MvAreaChartTable
                :label="label"
                :categories="categories"
                :columns="entries"
                :format-value="formatValue"
            />
        </template>
    </figure>
</template>

<style scoped>
.mv-area-chart {
    position: relative;
    margin: 0;
}
.mv-area-chart__svg {
    display: block;
    width: 100%;
    border-radius: 6px;
}
.mv-area-chart__grid {
    stroke: var(--app-chart-grid);
    stroke-width: 1;
    opacity: 0.7;
}
.mv-area-chart__guide {
    stroke: var(--app-text-grey);
    stroke-width: 1;
    stroke-dasharray: 3 3;
}
.mv-area-chart__axis {
    fill: var(--app-text-grey);
    font-size: 11px;
}
.mv-area-chart__line {
    fill: none;
    stroke-width: 2.5;
    stroke-linejoin: round;
    stroke-linecap: round;
}
.mv-area-chart__comparison {
    fill: none;
    stroke-width: 1.5;
    stroke-linejoin: round;
    pointer-events: none;
}
.mv-area-chart__dot {
    fill: var(--app-chart-1);
    stroke: var(--app-surface);
    stroke-width: 2;
}
.mv-area-chart__empty {
    margin: 0;
    color: var(--app-text-grey);
}
.mv-area-chart__live {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
}
</style>
