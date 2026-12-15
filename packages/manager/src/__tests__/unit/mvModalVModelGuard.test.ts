import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOTS = [resolve(__dirname, '../..'), resolve(__dirname, '../../../../storefront/src')];

function vueFiles(dir: string): string[] {
    return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) return entry.name === '__tests__' ? [] : vueFiles(path);
        return entry.name.endsWith('.vue') ? [path] : [];
    });
}

describe('MvModal usage', () => {
    it('never binds v-model: the modal has no model, it emits close and needs a v-if', () => {
        const offenders = ROOTS.flatMap(vueFiles).filter(file =>
            /<MvModal\b[^>]*\sv-model/.test(readFileSync(file, 'utf8')),
        );
        expect(offenders).toEqual([]);
    });
});
