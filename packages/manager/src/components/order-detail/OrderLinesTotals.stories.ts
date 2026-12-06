import type { Meta, StoryObj } from '@storybook/vue3';
import OrderLinesTotals from './OrderLinesTotals.vue';
import { setLocale } from '../../i18n';
import type { OrderDetail } from '../../api/orderDetail';
import type { OrderCheckFinding } from '../../utils/orderCheckMessages';
import type { FindingConsequence } from '../../utils/findingConsequence';

const meta: Meta<typeof OrderLinesTotals> = {
    title: 'Orders/OrderLinesTotals',
    component: OrderLinesTotals,
};

export default meta;
type Story = StoryObj<typeof OrderLinesTotals>;

const order = {
    currencyCode: 'RUB',
    lines: [],
    subTotalWithTax: 400000,
    shippingWithTax: 50000,
    totalWithTax: 450000,
    shippableAmount: 450000,
    soldTotalWithTax: null,
    customFields: {},
} as unknown as OrderDetail;

const overpaid: OrderCheckFinding = {
    id: 'overpaid-1',
    checkCode: 'order.overpaid',
    stage: 'on-edit',
    lineRef: null,
    severity: 'warning',
    messageKey: 'order.overpaid.paid-above-total',
    facts: { overpaidMinor: 50000 },
    computedAt: '2026-12-06T10:00:00Z',
    stale: false,
};

const args = (consequence: string): Story['args'] => ({
    order,
    retroTotal: null,
    lineDiscounts: new Map(),
    findings: [overpaid],
    consequences: new Map([[overpaid.id, { consequence } as unknown as FindingConsequence]]),
});

const inLocale = (locale: string) => [async () => void (await setLocale(locale))];

export const OverpaidWarn: Story = { args: args('warn'), loaders: inLocale('en') };
export const OverpaidHold: Story = { args: args('hold'), loaders: inLocale('en') };
export const OverpaidWarnRu: Story = { args: args('warn'), loaders: inLocale('ru') };
export const OverpaidHoldRu: Story = { args: args('hold'), loaders: inLocale('ru') };
