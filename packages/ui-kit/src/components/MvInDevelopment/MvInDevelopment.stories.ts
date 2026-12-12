import type { Meta, StoryObj } from '@storybook/vue3';
import MvInDevelopment from './MvInDevelopment.vue';

const meta: Meta<typeof MvInDevelopment> = {
    title: 'Atoms/MvInDevelopment',
    component: MvInDevelopment,
    tags: ['autodocs'],
    args: { badge: 'In development' },
};

export default meta;
type Story = StoryObj<typeof MvInDevelopment>;

export const Default: Story = {};

export const CustomPlaceholder: Story = { args: { placeholder: '0 %' } };
