import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const PACKAGES = resolve(__dirname, '../../../..');
const SKIP_DIRS = new Set(['node_modules', '__tests__', 'generated', 'MvMonthField']);

function vueFiles(dir: string): string[] {
    return readdirSync(dir).flatMap(entry => {
        const path = join(dir, entry);
        if (statSync(path).isDirectory()) return SKIP_DIRS.has(entry) ? [] : vueFiles(path);
        return path.endsWith('.vue') ? [path] : [];
    });
}

// The browser's native month/year input ignores the app language and theme; MvMonthField is the one control.
// Known limit: a type bound from a variable (`:type="kind"`) is not scanned.
describe('month and year inputs', () => {
    it('no template asks the browser for type="month" or type="week"', () => {
        const offenders = ['manager/src', 'storefront/src', 'ui-kit/src']
            .map(d => join(PACKAGES, d))
            .flatMap(vueFiles)
            .filter(file => /\btype=["'](month|week)["']/.test(readFileSync(file, 'utf8')));
        expect(offenders).toEqual([]);
    });
});
