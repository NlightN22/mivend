import { describe, expect, it } from 'vitest';
import { formatPercent } from '../../i18n/format';

describe('formatPercent', () => {
    it('keeps the decimal separator of the language and at most two decimals', () => {
        expect(formatPercent(12.5, 'ru-RU')).toBe('12,5');
        expect(formatPercent(12.5, 'en-US')).toBe('12.5');
        expect(formatPercent(1.2345, 'ru-RU')).toBe('1,23');
        expect(formatPercent(5, 'ru-RU')).toBe('5');
    });
});
