import type { Meta, StoryObj } from '@storybook/vue3';
import { router } from '../../router';
import { registerMock } from '../../../.storybook/graphql-mock-registry';
import ApprovalsInboxPage from './ApprovalsInboxPage.vue';

const meta: Meta<typeof ApprovalsInboxPage> = {
    title: 'Pages/Approvals/ApprovalsInboxPage',
    component: ApprovalsInboxPage,
    tags: ['autodocs'],
};

export default meta;
type Story = StoryObj<typeof ApprovalsInboxPage>;

const item = (
    id: string,
    type: string,
    number: string,
    state: string,
): Record<string, unknown> => ({
    id,
    type,
    documentId: id,
    documentNumber: number,
    subject: 'Customer 123',
    requestNumber: `${id}00`,
    createdAt: new Date().toISOString(),
    state,
    httpStatus: null,
    approvalUrl: null,
    failureKind: null,
    creditTriggers: null,
});

export const Default: Story = {
    loaders: [
        async () => {
            registerMock('ExternalApprovals', () => ({
                externalApprovals: {
                    totalItems: 2,
                    items: [
                        item('1', 'order', '1001', 'waiting'),
                        item('2', 'order', '1002', 'approved'),
                    ],
                },
            }));
            await router.push('/approvals');
        },
    ],
};

export const Empty: Story = {
    loaders: [
        async () => {
            registerMock('ExternalApprovals', () => ({
                externalApprovals: { totalItems: 0, items: [] },
            }));
            await router.push('/approvals');
        },
    ],
};

export const Mobile: Story = {
    ...Default,
    parameters: { viewport: { defaultViewport: 'mvMobile' } },
};
