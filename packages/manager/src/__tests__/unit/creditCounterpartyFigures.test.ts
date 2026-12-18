// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';

const adminApi = vi.fn();
vi.mock('../../api/client', () => ({ adminApi: (...args: unknown[]) => adminApi(...args) }));
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }));
vi.mock('../../components/contracts/contractFormat', () => ({
    formatDecimal: (value: string, currency: string) => `${value} ${currency}`,
}));

import CreditCounterpartyFigures from '../../components/partners/credit/CreditCounterpartyFigures.vue';

describe('CreditCounterpartyFigures', () => {
    beforeEach(() => {
        adminApi.mockReset();
    });

    it('shows each figure, and says there is no data instead of a zero', async () => {
        adminApi.mockResolvedValue({
            contractLimitChangeContext: {
                currency: 'USD',
                currentDebt: 0,
                overdueAmount: null,
                turnover12m: 1200,
                turnoverLast30Days: 100,
            },
        });
        const wrapper = mount(CreditCounterpartyFigures, { props: { contractId: '7' } });
        await flushPromises();
        const values = wrapper.findAll('dd').map(dd => dd.text());
        expect(values).toEqual([
            '0 USD',
            'partners.credit.change.lines.figures.unknown',
            '1200 USD',
            '100 USD',
        ]);
    });

    it('says the figures could not load', async () => {
        adminApi.mockRejectedValue(new Error('boom'));
        const wrapper = mount(CreditCounterpartyFigures, { props: { contractId: '7' } });
        await flushPromises();
        expect(wrapper.text()).toBe('partners.credit.change.lines.figures.failed');
    });
});
