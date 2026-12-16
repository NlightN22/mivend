import { describe, expect, it } from 'vitest';
import { staleDays, usageVariant } from '../../utils/partnerFinanceView';

describe('partner finance view rules', () => {
    const now = new Date('2026-12-16T00:00:00Z');
    it('marks ledger data older than two days as stale and fresh or missing data as not', () => {
        expect(staleDays('2026-12-14T12:00:00Z', now)).toBeNull();
        expect(staleDays('2026-12-10T00:00:00Z', now)).toBe(6);
        expect(staleDays(null, now)).toBeNull();
    });

    it('warns from 80 percent of the limit and is critical at or over it', () => {
        expect(usageVariant(79, 100)).toBe('normal');
        expect(usageVariant(80, 100)).toBe('warn');
        expect(usageVariant(100, 100)).toBe('danger');
        expect(usageVariant(5, 0)).toBe('normal');
    });
});
