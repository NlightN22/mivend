import { describe, expect, it } from 'vitest';
import { formatFileSize } from '../../i18n/format';

describe('formatFileSize', () => {
    it('shows kilobytes below a megabyte and megabytes above', () => {
        expect(formatFileSize(2048, 'en-US')).toBe('2 kB');
        expect(formatFileSize(5 * 1024 * 1024, 'en-US')).toBe('5 MB');
    });

    it('rounds to one decimal and follows the locale', () => {
        expect(formatFileSize(1536, 'en-US')).toBe('1.5 kB');
        expect(formatFileSize(1536, 'ru-RU')).toMatch(/^1,5\s/);
    });
});
