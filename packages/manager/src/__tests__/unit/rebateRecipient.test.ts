// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';

const api = vi.hoisted(() => ({ search: vi.fn() }));
vi.mock('../../api/partners', () => ({ fetchPartnerCounterparties: api.search }));

import RebateRecipient from '../../components/commercial-terms/RebateRecipient.vue';

const card = (props: Record<string, unknown>) =>
    mount(RebateRecipient, {
        props: { partnerId: '7', recipient: null, ...props },
        global: { plugins: [i18n] },
    });

describe('rebate recipient', () => {
    beforeEach(() => {
        setLocale('en');
        api.search.mockReset();
        api.search.mockResolvedValue({
            items: [{ counterpartyId: '11', name: 'Office', inn: null }],
        });
    });

    it('says why nothing will be transferred without a recipient or after it left', () => {
        expect(card({}).text()).toContain('No recipient is named');
        const departed = card({ recipient: { counterpartyId: '11', name: 'O', linked: false } });
        expect(departed.text()).toContain('no longer belongs to the partner');
        expect(departed.find('[data-testid="rebate-recipient-change"]').exists()).toBe(false);
    });

    it('offers the counterparties of the partner when it can be changed', async () => {
        const wrapper = card({ editable: true });
        await wrapper.get('[data-testid="rebate-recipient-change"]').trigger('click');
        await flushPromises();
        expect(api.search).toHaveBeenCalledWith('7', expect.any(Number), 0, '');
        const select = wrapper.findAll('button').find(b => b.text() === 'Select');
        await select?.trigger('click');
        expect(wrapper.emitted('choose')).toEqual([['11']]);
    });
});
