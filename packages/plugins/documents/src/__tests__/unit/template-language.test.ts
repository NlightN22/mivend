import { describe, expect, it } from 'vitest';

import { SITE_LANGUAGES } from '@mivend/plugin-site-language';

import { TEMPLATE_LANGUAGES, parseTemplateLanguage } from '../../templates/template-language';

describe('parseTemplateLanguage', () => {
    it('defaults to ru and accepts the two languages', () => {
        expect(parseTemplateLanguage(undefined)).toBe('ru');
        expect(parseTemplateLanguage(null)).toBe('ru');
        expect(parseTemplateLanguage('ru')).toBe('ru');
        expect(parseTemplateLanguage('en')).toBe('en');
    });

    it('refuses any other value with a stable code, an empty string included', () => {
        for (const value of ['de', 'EN', '']) {
            expect(() => parseTemplateLanguage(value)).toThrow(
                expect.objectContaining({
                    extensions: expect.objectContaining({ code: 'TEMPLATE_UNKNOWN_LANGUAGE' }),
                }),
            );
        }
    });
});

describe('template languages follow the site languages', () => {
    it('has a template language for every site language and no other', () => {
        expect([...TEMPLATE_LANGUAGES].sort()).toEqual([...SITE_LANGUAGES].sort());
    });
});
