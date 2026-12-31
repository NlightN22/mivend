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
        ariaLabel: 'Sales by month',
        emptyLabel: 'No sales in this period',
    },
};
export default meta;

export const Bars: StoryObj<typeof MvTrendChart> = {};
export const Lines: StoryObj<typeof MvTrendChart> = { args: { kind: 'line' } };
