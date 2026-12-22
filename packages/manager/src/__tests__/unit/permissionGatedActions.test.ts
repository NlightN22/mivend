import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// A right gates an action with MvPermissionButton (disabled with a reason), never with v-if on the button (ADR-011).
// Each legacy hit moves onto the mechanism and the baseline only goes down.
const LEGACY_HIDDEN_BY_RIGHT = 47;
const SRC = join(__dirname, '..', '..');

function vueFiles(dir: string): string[] {
    return readdirSync(dir).flatMap(name => {
        const path = join(dir, name);
        if (name === '__tests__') return [];
        return statSync(path).isDirectory() ? vueFiles(path) : path.endsWith('.vue') ? [path] : [];
    });
}

export function hiddenByRight(source: string): number {
    const tags = source.match(/<(?:MvButton|MvActionMenu)\b[^>]*>/g) ?? [];
    return tags.filter(tag => /\sv-if="[^"]*(?:hasPermission\(|\bcan[A-Z]\w*)/.test(tag)).length;
}

describe('actions gated by a right', () => {
    it('recognises a button hidden by a right', () => {
        expect(hiddenByRight('<MvButton v-if="canCreate" @click="go">x</MvButton>')).toBe(1);
        expect(hiddenByRight('<MvButton v-if="auth.hasPermission(\'A\')">x</MvButton>')).toBe(1);
        expect(hiddenByRight('<MvButton v-if="loaded">x</MvButton>')).toBe(0);
        expect(
            hiddenByRight('<MvPermissionButton :allowed="canCreate">x</MvPermissionButton>'),
        ).toBe(0);
    });

    it('has no more buttons hidden by a right than the baseline', () => {
        const hits = vueFiles(SRC).filter(file => hiddenByRight(readFileSync(file, 'utf8')) > 0);
        const total = vueFiles(SRC).reduce(
            (sum, file) => sum + hiddenByRight(readFileSync(file, 'utf8')),
            0,
        );
        expect(total, hits.join('\n')).toBeLessThanOrEqual(LEGACY_HIDDEN_BY_RIGHT);
    });
});
