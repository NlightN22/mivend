import { describe, expect, it, vi } from 'vitest';

vi.mock('../../utils/lazyLabels', () => ({
    tr: (key: string, params?: Record<string, unknown>) =>
        params ? `${key} ${JSON.stringify(params)}` : key,
}));

import { buildActivityFeed, type SubmittedApproval } from '../../api/dashboard';
import { mapWorkTask } from '../../api/workTasks';

const approval = (id: string, createdAt: string, title: string): SubmittedApproval =>
    mapWorkTask(
        {
            approvalId: id,
            taskId: `t-${id}`,
            title,
            createdAt,
            approvalType: 'credit.limit-exceeded',
            documentNumber: '1002',
            counterparty: 'Customer 123',
        },
        null,
    );

describe('buildActivityFeed', () => {
    it('lists the approvals waiting for the user, newest first', () => {
        const items = buildActivityFeed(
            [],
            [
                approval('a', '2026-12-01T10:00:00.000Z', 'Discount 1001'),
                approval('b', '2026-12-02T10:00:00.000Z', 'Credit 1002'),
            ],
        );
        expect(items.map(i => i.id)).toEqual(['approval-t-b', 'approval-t-a']);
        expect(items[0].text).toContain('dashboardParts.activity.approvalWaiting');
        expect(items[0].text).toContain(
            'dashboardParts.approvalKind.creditLimitExceeded · 1002 · Customer 123',
        );
    });
});
