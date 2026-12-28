// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { i18n, setLocale } from '../../i18n';
import ruOverdue from '../../i18n/ru/overdueBreakdown';
import enOverdue from '../../i18n/en/overdueBreakdown';

const api = vi.hoisted(() => ({ breakdown: vi.fn(), documents: vi.fn() }));
vi.mock('../../api/overdueBreakdown', () => ({
    fetchOverdueBreakdown: api.breakdown,
    fetchOverdueDocuments: api.documents,
}));

import OverdueBreakdownPanel from '../../components/partners/OverdueBreakdownPanel.vue';

const line = {
    contractId: '5',
    contractName: 'Main contract',
    organizationName: 'Org',
    currency: 'USD',
    termDays: 30,
    individualTerm: true,
    overdue: 12000,
    balance: 20000,
    oldestDueDate: '2026-12-01T00:00:00Z',
    daysOverdue: 27,
};
const mountPanel = (): ReturnType<typeof mount> =>
    mount(OverdueBreakdownPanel, {
        props: { counterpartyId: '1' },
        global: { plugins: [i18n] },
    });

describe('overdue breakdown panel', () => {
    beforeEach(() => {
        setLocale('en');
        api.breakdown.mockReset();
        api.documents.mockReset();
    });

    it('shows the contract with its term, the individual mark and the overpayment elsewhere', async () => {
        api.breakdown.mockResolvedValue({
            contracts: [line],
            overpaymentOtherContracts: [{ currency: 'USD', amount: 5000 }],
        });
        const w = mountPanel();
        await flushPromises();
        const card = w.get('[data-testid=overdue-contract-5]').text();
        expect(card).toContain('Main contract');
        expect(card).toContain('term 30 days');
        expect(card).toContain('Individual term');
        expect(card).toContain('$120.00');
        expect(w.get('[data-testid=overdue-overpayment]').text()).toContain('(not offset)');
        expect(api.documents).not.toHaveBeenCalled();
    });

    it('loads the documents of a contract only when it is expanded', async () => {
        api.breakdown.mockResolvedValue({ contracts: [line], overpaymentOtherContracts: [] });
        api.documents.mockResolvedValue([
            {
                number: 'D-1',
                date: '2026-11-01T00:00:00Z',
                dueDate: '2026-12-01T00:00:00Z',
                daysOverdue: 27,
                currency: 'USD',
                openAmount: 12000,
            },
        ]);
        const w = mountPanel();
        await flushPromises();
        await w.get('[data-testid=overdue-contract-5] button').trigger('click');
        await flushPromises();
        expect(api.documents).toHaveBeenCalledWith('1', '5');
        expect(w.text()).toContain('D-1');
        expect(w.text()).toContain('27');
    });

    it('says so when no contract is overdue and when the breakdown is not available', async () => {
        api.breakdown.mockResolvedValue({ contracts: [], overpaymentOtherContracts: [] });
        const w = mountPanel();
        await flushPromises();
        expect(w.text()).toContain('No contract has overdue debt');
        api.breakdown.mockResolvedValue(null);
        const none = mountPanel();
        await flushPromises();
        expect(none.text()).toContain('not available');
    });

    it('keeps the catalogues in step in en and ru', () => {
        const keys = (o: object, p = ''): string[] =>
            Object.entries(o).flatMap(([k, v]) =>
                typeof v === 'object' ? keys(v as object, `${p}${k}.`) : [`${p}${k}`],
            );
        expect(keys(ruOverdue).sort()).toEqual(keys(enOverdue).sort());
    });
});
