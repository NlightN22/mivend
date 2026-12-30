// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';

const fetchAll = vi.fn();
const download = vi.fn();
vi.mock('../../api/creditTermGaps', () => ({
    creditTermGapKey: (code: string) => `partners.defects.creditTerms.gaps.${code}`,
    fetchAllCreditTermGaps: (...args: unknown[]) => fetchAll(...args),
    fetchCreditTermGaps: vi.fn(),
    CREDIT_TERM_GAP_CODES: [],
}));
vi.mock('../../utils/csv', () => ({ downloadCsv: (...args: unknown[]) => download(...args) }));
vi.mock('../../composables/usePagedWorklist', () => ({
    usePagedWorklist: () => ({ items: { value: [] }, conditions: { value: [] } }),
    worklistFilter: () => ({}),
}));
vi.mock('../../components/partners/DefectWorklistTable.vue', () => ({
    default: { template: '<div><slot name="toolbar-end" /></div>' },
}));

import CreditTermGapsTab from '../../components/partners/CreditTermGapsTab.vue';

describe('payment term gaps export', () => {
    beforeEach(() => {
        fetchAll.mockReset();
        download.mockReset();
    });

    it('warns when the file holds only the first rows', async () => {
        await setLocale('en');
        fetchAll.mockResolvedValue({ items: [], truncated: true });
        const tab = mount(CreditTermGapsTab, {
            props: { administratorId: '1' },
            global: { plugins: [i18n] },
        });
        expect(tab.find('[data-testid="credit-term-gaps-truncated"]').exists()).toBe(false);
        await tab.get('[data-testid="credit-term-gaps-export"]').trigger('click');
        await flushPromises();
        expect(download).toHaveBeenCalledOnce();
        expect(tab.get('[data-testid="credit-term-gaps-truncated"]').text()).toContain(
            'only the first rows',
        );
    });

    it('shows no warning when everything fits', async () => {
        await setLocale('en');
        fetchAll.mockResolvedValue({ items: [], truncated: false });
        const tab = mount(CreditTermGapsTab, {
            props: { administratorId: '1' },
            global: { plugins: [i18n] },
        });
        await tab.get('[data-testid="credit-term-gaps-export"]').trigger('click');
        await flushPromises();
        expect(tab.find('[data-testid="credit-term-gaps-truncated"]').exists()).toBe(false);
    });
});
