import { TemplateError } from './template-errors';

export const TEMPLATE_LANGUAGES = ['ru', 'en'] as const;
export type TemplateLanguage = (typeof TEMPLATE_LANGUAGES)[number];
export const FALLBACK_TEMPLATE_LANGUAGE: TemplateLanguage = 'ru';

export function parseTemplateLanguage(value: string | null | undefined): TemplateLanguage {
    if (value === undefined || value === null) return FALLBACK_TEMPLATE_LANGUAGE;
    const found = TEMPLATE_LANGUAGES.find(l => l === value);
    if (!found) throw new TemplateError('unknownLanguage', [value]);
    return found;
}
