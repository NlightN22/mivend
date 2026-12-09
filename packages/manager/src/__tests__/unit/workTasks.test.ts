import { describe, expect, it } from 'vitest';

import {
    describeWorkTask,
    mapWorkTask,
    workKindLabelKey,
    workCardUrl,
    workTasksUrl,
} from '../../api/workTasks';

const SESSION = {
    accessToken: 't',
    apiBaseUrl: 'https://work.example.com',
    source: 'mivend',
    hubBaseUrl: 'https://hub.example.com',
};

describe('workTasksUrl', () => {
    it('asks for approvals of this source in the given scope and state', () => {
        const url = new URL(workTasksUrl(SESSION, { scope: 'initiated', state: 'completed' }));
        expect(url.pathname).toBe('/api/v1/tasks');
        expect(Object.fromEntries(url.searchParams)).toEqual({
            scope: 'initiated',
            state: 'completed',
            type: 'approval',
            source: 'mivend',
            size: '100',
        });
    });

    it('passes the search text and cursor and never asks for more than 100', () => {
        const url = new URL(
            workTasksUrl(SESSION, {
                scope: 'mine',
                state: 'open',
                q: '1001',
                cursor: 'c',
                size: 500,
            }),
        );
        expect(url.searchParams.get('q')).toBe('1001');
        expect(url.searchParams.get('cursor')).toBe('c');
        expect(url.searchParams.get('size')).toBe('100');
    });
});

describe('mapWorkTask', () => {
    it('keeps the fields, turns empty values into null and builds the Hub card link', () => {
        const task = mapWorkTask(
            {
                approvalId: 'a/1',
                taskId: 't1',
                title: 'T',
                overdue: true,
                dueDate: '',
                createdAt: 'x',
            },
            'https://hub.example.com',
        );
        expect(task).toMatchObject({ taskId: 't1', title: 'T', overdue: true, dueDate: null });
        expect(task.cardUrl).toBe('https://hub.example.com/approvals/a%2F1');
    });

    it('has no card link without a Hub base URL or with a broken one', () => {
        expect(workCardUrl(null, 'a')).toBeNull();
        expect(workCardUrl('not a url', 'a')).toBeNull();
        expect(workCardUrl('https://hub.example.com', '')).toBeNull();
    });
});

describe('describeWorkTask', () => {
    const translate = (key: string): string => `[${key}]`;

    it('shows the translated type, the document number and the counterparty', () => {
        expect(
            describeWorkTask(
                {
                    approvalType: 'credit.limit-exceeded',
                    title: 'Order approval',
                    documentNumber: '1001',
                    counterparty: 'Customer 123',
                },
                translate,
            ),
        ).toBe('[dashboardParts.approvalKind.creditLimitExceeded] · 1001 · Customer 123');
    });

    it('shows an unknown kind code as it is, not the Work title, and skips missing parts', () => {
        expect(
            describeWorkTask(
                {
                    approvalType: 'brand-new',
                    title: 'Brand new',
                    documentNumber: null,
                    counterparty: null,
                },
                translate,
            ),
        ).toBe('brand-new');
    });
});

describe('workKindLabelKey', () => {
    it('maps every contract kind to a label key and nothing else', () => {
        expect(workKindLabelKey('price.below-floor')).toBe(
            'dashboardParts.approvalKind.priceBelowFloor',
        );
        expect(workKindLabelKey('territory.product-transfer')).toBe(
            'dashboardParts.approvalKind.territoryProductTransfer',
        );
        expect(workKindLabelKey('toString')).toBeNull();
        expect(workKindLabelKey('brand.new')).toBeNull();
    });
});
