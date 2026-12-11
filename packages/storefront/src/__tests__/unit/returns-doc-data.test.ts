import { describe, expect, it } from 'vitest';
import { toDocData, type ReturnSummary } from '../../pages/returns/useReturns';

const item = (over: Partial<ReturnSummary>): ReturnSummary => ({
    id: '1',
    number: '100',
    issueDate: '2026-03-05T10:00:00Z',
    amount: 460000,
    currencyCode: 'RUB',
    orderCode: '5001',
    ...over,
});

describe('return row data', () => {
    it('names the return by number and links the order by its number', () => {
        const row = toDocData(item({}));
        expect(row.name).toContain('100');
        expect(row.meta).toContain('5001');
        expect(row.actions).toEqual([]);
        expect(row.downloadUrl).toBeNull();
    });

    it('shows dashes for a missing date and amount and has no order reference without an order', () => {
        const row = toDocData(item({ issueDate: null, amount: null, orderCode: null }));
        expect(row.date).toBe('—');
        expect(row.amount).toBe('—');
        expect(row.meta).not.toContain('5001');
    });
});
