import type { Meta, StoryObj } from '@storybook/vue3';
import { ref } from 'vue';
import MvTextarea from './MvTextarea.vue';

const meta: Meta<typeof MvTextarea> = {
    title: 'Atoms/MvTextarea',
    component: MvTextarea,
    tags: ['autodocs'],
    argTypes: { disabled: { control: 'boolean' }, error: { control: 'boolean' } },
    args: { modelValue: '', rows: 3, placeholder: 'Reason', disabled: false, error: false },
};

export default meta;
type Story = StoryObj<typeof MvTextarea>;

export const Default: Story = {
    render: args => ({
        components: { MvTextarea },
        setup: () => ({ args, value: ref('') }),
        template: '<MvTextarea v-model="value" v-bind="args" />',
    }),
};

export const WithError: Story = { args: { error: true } };
