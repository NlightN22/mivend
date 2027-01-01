import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import en from '../../i18n/en/printTemplates';
import ru from '../../i18n/ru/printTemplates';

// Every value a contract print can report as missing needs a ru/en label (the panel never shows a raw code).
const REGISTRY = join(
    __dirname,
    '../../../../plugins/documents/src/contract-forms/contract-form-kinds.ts',
);
const codes = [
    ...new Set(
        [...readFileSync(REGISTRY, 'utf8').matchAll(/\b[a-zA-Z]+\(\s*'([a-zA-Z]+)',/g)].map(
            m => m[1],
        ),
    ),
];

describe('contract form placeholder labels', () => {
    it('reads the codes of the registry', () => {
        expect(codes).toContain('organizationSignerPosition');
        expect(codes.length).toBeGreaterThan(30);
    });

    it.each([
        ['ru', ru],
        ['en', en],
    ])('has a %s label for every placeholder code', (_lang, dict) => {
        const names = (dict as { placeholders: { names: Record<string, string> } }).placeholders
            .names;
        expect(codes.filter(c => !names[c])).toEqual([]);
    });
});
