import type { Meta, StoryObj } from '@storybook/vue3';
import { registerMock } from '../../../.storybook/graphql-mock-registry';
import { setLocale } from '../../i18n';
import OrderContractPanel from './OrderContractPanel.vue';

const meta: Meta<typeof OrderContractPanel> = {
    title: 'Orders/OrderContractPanel',
    component: OrderContractPanel,
};

export default meta;
type Story = StoryObj<typeof OrderContractPanel>;

const args = (missingTone: 'warning' | 'danger'): Story['args'] => ({
    orderId: '1',
    locked: false,
    blockedSkus: [],
    blockedTone: 'warning',
    missingTone,
});

const noContracts = (locale: string) => [
    async () => {
        registerMock('OrderContracts', () => ({ orderContracts: [] }));
        await setLocale(locale);
    },
];

export const NoContractWarn: Story = { args: args('warning'), loaders: noContracts('en') };
export const NoContractHold: Story = { args: args('danger'), loaders: noContracts('en') };
export const NoContractWarnRu: Story = { args: args('warning'), loaders: noContracts('ru') };
export const NoContractHoldRu: Story = { args: args('danger'), loaders: noContracts('ru') };
