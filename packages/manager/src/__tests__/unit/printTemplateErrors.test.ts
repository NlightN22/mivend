import { describe, expect, it } from 'vitest';
import { AdminApiError } from '../../api/client';
import {
    PRINT_TEMPLATE_ERROR_KEYS,
    isTemplateMissingOrUnapproved,
    printTemplateErrorMessage,
} from '../../api/printTemplateErrors';
import en from '../../i18n/en/printTemplates';
import ru from '../../i18n/ru/printTemplates';

function lookup(tree: unknown, key: string): unknown {
    return key
        .split('.')
        .slice(1)
        .reduce<unknown>(
            (node, part) => (node as Record<string, unknown> | undefined)?.[part],
            tree,
        );
}

describe('print template errors', () => {
    it('names the missing values with the given labels', () => {
        const missing = new AdminApiError('x', {
            code: 'TEMPLATE_VALUE_MISSING',
            names: ['a', 'b'],
        });
        expect(
            printTemplateErrorMessage(
                missing,
                (_k, p) => p.names,
                c => c.toUpperCase(),
            ),
        ).toBe('A, B');
    });

    it('has every key in both languages', () => {
        for (const key of PRINT_TEMPLATE_ERROR_KEYS) {
            expect(typeof lookup(en, key), key).toBe('string');
            expect(typeof lookup(ru, key), key).toBe('string');
        }
    });

    it('passes the size limit in kilobytes and the placeholder names to the text', () => {
        const big = new AdminApiError('x', { code: 'TEMPLATE_TOO_LARGE', maxBytes: 524288 });
        expect(printTemplateErrorMessage(big, (_k, p) => String(p.limitKb))).toBe('512');
        const names = new AdminApiError('x', {
            code: 'TEMPLATE_UNKNOWN_PLACEHOLDER',
            names: ['a', 'b'],
        });
        expect(printTemplateErrorMessage(names, (_k, p) => p.names)).toBe('a, b');
    });

    it('keeps the server text for an unknown code and for a plain error', () => {
        expect(printTemplateErrorMessage(new AdminApiError('Odd', { code: 'NEW' }), k => k)).toBe(
            'Odd',
        );
        expect(printTemplateErrorMessage(new Error('Network down'), k => k)).toBe('Network down');
    });

    it('does not hand-write the size limit in the texts', () => {
        for (const tree of [en, ru]) {
            const text = String(lookup(tree, 'printTemplates.errors.tooLarge'));
            expect(text).toContain('{limitKb}');
            expect(text).not.toMatch(/\d+\s*(KB|КБ)/);
        }
    });

    it('tells a missing or unapproved template from the other refusals', () => {
        expect(
            isTemplateMissingOrUnapproved(new AdminApiError('x', { code: 'TEMPLATE_NOT_FOUND' })),
        ).toBe(true);
        expect(
            isTemplateMissingOrUnapproved(
                new AdminApiError('x', { code: 'TEMPLATE_NOT_APPROVED' }),
            ),
        ).toBe(true);
        expect(
            isTemplateMissingOrUnapproved(
                new AdminApiError('x', { code: 'TEMPLATE_VALUE_MISSING' }),
            ),
        ).toBe(false);
    });

    it('has the same placeholder names in both languages', () => {
        expect(Object.keys(ru.placeholders.names)).toEqual(Object.keys(en.placeholders.names));
    });
});
