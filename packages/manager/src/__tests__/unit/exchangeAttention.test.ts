// @vitest-environment jsdom
import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';

import ExchangeAttentionPanel from '../../components/dashboard/ExchangeAttentionPanel.vue';
import { fetchExchangeAttention } from '../../api/exchangeAttention';
import { i18n } from '../../i18n';

const outbox = vi.fn();
const streams = vi.fn();

vi.mock('../../api/exchangeHealth', () => ({
    fetchOutboxHealth: () => outbox(),
    fetchStreamHealth: () => streams(),
}));
vi.mock('@mivend/ui-kit', () => ({
    MvBlockError: { template: '<div data-testid="block-error" />' },
    MvStatusBadge: { template: '<b><slot /></b>' },
}));

const UNITS = { s: 's', min: 'min', h: 'h', d: 'd' };
const outRow = (o: Record<string, unknown>): Record<string, unknown> => ({
    eventType: 'order.confirmed',
    pending: 0,
    stuck: 0,
    maxRetryCount: 0,
    attention: false,
    oldestPendingAt: null,
    lastError: null,
    ...o,
});

beforeEach(() => {
    outbox.mockReset().mockResolvedValue({
        integrationOutboxHealth: [],
        rejectedOrderCount: 0,
        integrationUnsentOrderHealth: [],
    });
    streams.mockReset().mockResolvedValue({ integrationStreamHealth: { streams: [] } });
});

describe('exchange attention', () => {
    it('keeps only the rows the server marked, with retries and the last error', async () => {
        outbox.mockResolvedValue({
            integrationUnsentOrderHealth: [],
            integrationOutboxHealth: [
                outRow({ eventType: 'contract.changed' }),
                outRow({
                    stuck: 5,
                    pending: 5,
                    maxRetryCount: 14,
                    attention: true,
                    oldestPendingAt: new Date(Date.now() - 3 * 3600_000).toISOString(),
                    lastError: 'registry 409',
                }),
            ],
        });
        const result = await fetchExchangeAttention(UNITS);
        expect(result.outbound).toHaveLength(1);
        expect(result.outbound[0]).toMatchObject({
            name: 'order.confirmed',
            count: 5,
            retries: 14,
            error: 'registry 409',
        });
        expect(result.inbound).toEqual([]);
    });

    it('lists unsent paid orders as separate failed and waiting rows', async () => {
        outbox.mockResolvedValue({
            integrationOutboxHealth: [],
            integrationUnsentOrderHealth: [
                { kind: 'failed', count: 4, stuck: 4, oldestAt: null, attention: true },
                { kind: 'waiting', count: 11, stuck: 0, oldestAt: null, attention: false },
            ],
        });
        const result = await fetchExchangeAttention(UNITS);
        expect(result.unsent.map(u => [u.name, u.count, u.pending])).toEqual([['failed', 4, 4]]);
    });

    it('lists an inbound stream with attention', async () => {
        streams.mockResolvedValue({
            integrationStreamHealth: {
                streams: [
                    {
                        stream: 'bank',
                        attention: false,
                        failed: 0,
                        pending: 0,
                        oldestPendingAt: null,
                    },
                    {
                        stream: 'product',
                        attention: true,
                        failed: 2,
                        pending: 7,
                        oldestPendingAt: null,
                    },
                ],
            },
        });
        const result = await fetchExchangeAttention(UNITS);
        expect(result.inbound.map(i => [i.name, i.count, i.pending])).toEqual([['product', 2, 7]]);
    });

    async function render(): Promise<ReturnType<typeof mount>> {
        const router = createRouter({ history: createMemoryHistory(), routes: [] });
        const w = mount(ExchangeAttentionPanel, { global: { plugins: [router, i18n] } });
        await flushPromises();
        return w;
    }

    it('says the queues are healthy when nothing needs attention', async () => {
        const w = await render();
        expect(w.find('[data-testid="attention-row"]').exists()).toBe(false);
        expect(w.text()).toContain(i18n.global.t('dashboardParts.exchangeAttention.healthy'));
    });

    it('shows a row per stuck type and a link to the exchange pages', async () => {
        outbox.mockResolvedValue({
            integrationUnsentOrderHealth: [],
            integrationOutboxHealth: [
                outRow({ stuck: 5, pending: 5, maxRetryCount: 14, attention: true }),
            ],
        });
        const w = await render();
        expect(w.findAll('[data-testid="attention-row"]')).toHaveLength(1);
        expect(w.text()).toContain('order.confirmed');
        expect(w.find('a').attributes('href')).toBe('/settings/integration-health');
    });

    it('shows the block error when the load fails', async () => {
        outbox.mockRejectedValue(new Error('x'));
        vi.spyOn(console, 'warn').mockImplementation(() => undefined);
        const w = await render();
        expect(w.find('[data-testid="block-error"]').exists()).toBe(true);
    });
});
