import type { Meta, StoryObj } from '@storybook/vue3';
import MvAreaChart from './MvAreaChart.vue';

const meta: Meta<typeof MvAreaChart> = {
    title: 'Molecules/MvAreaChart',
    component: MvAreaChart,
    args: {
        categories: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun'],
        series: [
            {
                key: 'a',
                label: 'Sales',
                legendLabel: '2026',
                values: [120, 90, 140, 160, null, null],
            },
        ],
        comparison: { label: '2025', values: [100, 95, 120, 60, 130, 150] },
        label: 'Sales by month',
        emptyLabel: 'No sales in this period',
        height: 220,
    },
};
export default meta;

export const WithComparison: StoryObj<typeof MvAreaChart> = {};
export const Single: StoryObj<typeof MvAreaChart> = { args: { comparison: undefined } };
