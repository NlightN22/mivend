import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import enGlossary from '../../i18n/en/glossary';
import ruGlossary from '../../i18n/ru/glossary';
import { GLOSSARY_TERMS } from '../../utils/glossaryTerms';

const pagesDir = join(__dirname, '../../pages');
const HINTED_AREAS = ['commercial-terms', 'special-terms', 'marketing'];
const files = HINTED_AREAS.flatMap(area =>
    readdirSync(join(pagesDir, area))
        .filter(f => f.endsWith('Page.vue'))
        .map(f => `${area}/${f}`),
);

describe('help hints standard', () => {
    it('has name, what it is, what it is for and how to work with it, in both languages, for every code', () => {
        for (const glossary of [enGlossary, ruGlossary] as Record<string, unknown>[]) {
            for (const code of GLOSSARY_TERMS) {
                const entry = glossary[code] as Record<string, string> | undefined;
                for (const key of ['name', 'short', 'purpose', 'how']) {
                    expect(entry?.[key], `${code}.${key}`).toBeTruthy();
                }
            }
        }
    });

    it('has no glossary text without a registered code', () => {
        for (const glossary of [enGlossary, ruGlossary]) {
            const codes = Object.keys(glossary).filter(k => k !== 'ask');
            expect(codes.sort()).toEqual([...GLOSSARY_TERMS].sort());
        }
    });

    it.each(files)('the title of %s carries a hint', file => {
        const source = readFileSync(join(pagesDir, file), 'utf8');
        const titled = source.includes('<CommercialTermsShell') || source.includes('<h1');
        if (!titled) return;
        const hinted =
            /<CommercialTermsShell[^>]*\bterm="/.test(source) ||
            source.includes('<GlossaryHint') ||
            source.includes('<PolicyHelp');
        expect(hinted, `${file} has a title without a glossary hint`).toBe(true);
    });
});
