// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { mount, flushPromises } from '@vue/test-utils';
import { createI18n } from 'vue-i18n';
import en from '../../i18n/en/externalApprovals';

const { fetchExternalApprovalHealth } = vi.hoisted(() => ({
    fetchExternalApprovalHealth: vi.fn(),
}));
vi.mock('../../api/externalApprovals', () => ({ fetchExternalApprovalHealth }));

import IntegrationApprovalsSection from '../../components/exchange-health/IntegrationApprovalsSection.vue';

const requests = Object.fromEntries(
    [
        'queued',
        'sent',
        'waiting',
        'notRequired',
        'approved',
        'rejected',
        'returned',
        'cancelled',
        'failed',
    ].map(k => [k, 0]),
);

async function render(errors: number) {
    fetchExternalApprovalHealth.mockResolvedValueOnce({
        requests,
        results: { applied: 0, stale: 0, rejected: 0, foreign: 0, errors },
        oldestWaitingSeconds: null,
        problems: [],
        problemsTruncated: false,
    });
    const i18n = createI18n({
        legacy: false,
        locale: 'en',
        messages: { en: { externalApprovals: en } },
    });
    const w = mount(IntegrationApprovalsSection, {
        global: {
            plugins: [i18n],
            stubs: { ExchangeStaticTable: true, MvNotice: true },
        },
    });
    await flushPromises();
    return w.get('[data-test="rejected-results"]');
}

describe('IntegrationApprovalsSection rejected results', () => {
    it('shows the count as a problem badge when results were rejected', async () => {
        const row = await render(3);
        expect(row.text()).toContain('Rejected approval results (last 7 days)');
        expect(row.text()).toContain('3');
        expect(row.find('.mv-status-badge, [class*="badge"]').exists()).toBe(true);
    });

    it('is quiet with a plain zero when nothing was rejected', async () => {
        const row = await render(0);
        expect(row.text()).toContain('0');
        expect(row.find('[class*="badge"]').exists()).toBe(false);
    });
});
