import type { Meta, StoryObj } from '@storybook/vue3';
import MvHelpHint from './MvHelpHint.vue';

const meta: Meta<typeof MvHelpHint> = {
    title: 'Molecules/MvHelpHint',
    component: MvHelpHint,
    tags: ['autodocs'],
    args: {
        label: 'What is a partner?',
        title: 'Partner',
        text: 'The unit managing commercial relations, combining one or more counterparties.',
    },
};

export default meta;
type Story = StoryObj<typeof MvHelpHint>;

export const Default: Story = {};
