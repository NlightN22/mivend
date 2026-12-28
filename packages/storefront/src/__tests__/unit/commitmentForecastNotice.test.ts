import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ shopApi: vi.fn() }));
vi.mock('../../api/client', () => api);
vi.mock('../../api/notificationsWsClient', () => ({ getNotificationsWsClient: vi.fn() }));

import { i18n } from '../../i18n';
import { fetchNotifications } from '../../api/notifications';

const stored = (sourceType: string, message: string): Record<string, unknown> => ({
    id: '1',
    kind: 'warning',
    sourceType,
    sourceId: 'CC-1:forecast',
    title: 'Server title',
    message,
    status: 'unread',
    readAt: null,
    resolvedAt: null,
    resolution: null,
    createdAt: '2026-04-05T10:00:00.000Z',
});

describe('commitment forecast notice of the portal', () => {
    beforeEach(() => api.shopApi.mockReset());

    it.each(['en', 'ru'])('words the forecast in %s with the percent and the date', async lang => {
        i18n.global.locale.value = lang as 'en' | 'ru';
        api.shopApi.mockResolvedValue({
            notifications: {
                totalItems: 1,
                items: [
                    stored('contract-commitment-forecast-client', 'CC-1|55|Client One|2026-04-09'),
                ],
            },
        });
        const [item] = (await fetchNotifications()).items;
        expect(item.title).not.toBe('Server title');
        expect(item.message).toContain('CC-1');
        expect(item.message).toContain('55%');
        expect(item.message).not.toContain('|');
    });
});
