import { describe, expect, it } from 'vitest';
import { formatDateTime } from '../i18n/format';

const ISO = '2026-03-05T14:07:00';

describe('formatDateTime', () => {
    it('includes day, month, year and time in ru', () => {
        const out = formatDateTime(ISO, 'ru-RU');
        expect(out).toContain('2026');
        expect(out).toContain('14:07');
        expect(out).toMatch(/^5 мар/);
    });

    it('includes day, month, year and time in en', () => {
        const out = formatDateTime(ISO, 'en-US');
        expect(out).toContain('2026');
        expect(out).toContain('Mar 5');
        expect(out).toMatch(/2:07\s?PM/);
    });
});
