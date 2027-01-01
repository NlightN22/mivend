import type { Meta, StoryObj } from '@storybook/vue3';
import MvTrendChart from './MvTrendChart.vue';

const meta: Meta<typeof MvTrendChart> = {
    title: 'Molecules/MvTrendChart',
    component: MvTrendChart,
    args: {
        categories: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
        series: [
            { key: 'a', label: 'Brand A', values: [120, 90, 140, 0, 160, 180] },
            { key: 'b', label: 'Brand B', values: [60, 70, null, 40, 80, 90] },
        ],
        label: 'Sales by month',
        emptyLabel: 'No sales in this period',
    },
};
export default meta;

export const Bars: StoryObj<typeof MvTrendChart> = {};
export const Lines: StoryObj<typeof MvTrendChart> = { args: { kind: 'line' } };
export const CompactWithComparison: StoryObj<typeof MvTrendChart> = {
    args: {
        series: [{ key: 'a', label: 'Current', values: [120, 90, 140, 0, 160, 180] }],
        comparison: { label: 'Year ago', values: [100, 95, 120, 60, 130, 150] },
        trend: { label: 'Trend', values: [null, null, 117, 77, 100, 113] },
        height: 180,
    },
};
