import { describe, expect, it } from 'vitest';

import { formatDocumentDate } from '../../contract-forms/contract-date-format';

describe('formatDocumentDate', () => {
    it('formats an ISO date or timestamp per language and passes other text through', () => {
        expect(formatDocumentDate('2026-03-05', 'ru')).toBe('05.03.2026');
        expect(formatDocumentDate('2026-03-05T10:00:00.000Z', 'ru')).toBe('05.03.2026');
        expect(formatDocumentDate('2026-03-05', 'en')).toBe('2026-03-05');
        expect(formatDocumentDate('on request', 'ru')).toBe('on request');
    });

    it('answers null for an empty value', () => {
        expect(formatDocumentDate(null, 'ru')).toBeNull();
        expect(formatDocumentDate(undefined, 'en')).toBeNull();
        expect(formatDocumentDate('', 'ru')).toBeNull();
    });
});
