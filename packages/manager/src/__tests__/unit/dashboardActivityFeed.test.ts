import { describe, expect, it, vi } from 'vitest';

vi.mock('../../utils/lazyLabels', () => ({
    tr: (key: string, params?: Record<string, unknown>) =>
        params ? `${key} ${JSON.stringify(params)}` : key,
}));

import { buildActivityFeed, type SubmittedApproval } from '../../api/dashboard';

const approval = (
    id: string,
    createdAt: string,
    documentNumber: string | null,
): SubmittedApproval => ({
    id,
    type: 'order',
    documentId: id,
    documentNumber,
    subject: null,
    createdAt,
    state: 'waiting',
});

describe('buildActivityFeed', () => {
    it('lists external approval requests as sent for approval, newest first', () => {
        const items = buildActivityFeed(
            [],
            [
                approval('a', '2026-12-01T10:00:00.000Z', '1001'),
                approval('b', '2026-12-02T10:00:00.000Z', '1002'),
            ],
        );
        expect(items.map(i => i.id)).toEqual(['approval-b', 'approval-a']);
        expect(items[0].text).toContain('dashboardParts.activity.submitted');
        expect(items[0].text).toContain('1002');
    });

    it('does not fail on a request without a document number', () => {
        const [item] = buildActivityFeed([], [approval('a', '2026-12-01T10:00:00.000Z', null)]);
        expect(item.id).toBe('approval-a');
        expect(item.text).toContain('dashboardParts.activity.submittedNoNumber');
    });
});
