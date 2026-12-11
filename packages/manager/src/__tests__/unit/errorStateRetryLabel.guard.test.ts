import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import ru from '../../i18n/ru/common';
import en from '../../i18n/en/common';

const roots = [join(__dirname, '../..'), join(__dirname, '../../../../storefront/src')];

function vueFiles(dir: string): string[] {
    return readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return name === '__tests__' ? [] : vueFiles(path);
        return path.endsWith('.vue') ? [path] : [];
    });
}

describe('MvErrorState retry label', () => {
    it('is passed by every usage in both portals, never defaulted to English', () => {
        const missing = roots.flatMap(vueFiles).flatMap(file => {
            const tags = readFileSync(file, 'utf8').match(/<MvErrorState\b[^>]*>/g) ?? [];
            return tags.some(tag => !tag.includes('retry-label')) ? [file] : [];
        });
        expect(missing).toEqual([]);
    });

    it('has the shared retry key in ru and en of the manager', () => {
        expect(ru.retry).toBe('Повторить');
        expect(en.retry).toBeTruthy();
    });
});
