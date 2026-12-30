import { I18nError } from '@vendure/core';

// Stable codes; the manager translates them, the English text is the fallback.
export const TEMPLATE_ERRORS = {
    unknownKind: ['TEMPLATE_UNKNOWN_KIND', 'Unknown template kind'],
    unknownLanguage: ['TEMPLATE_UNKNOWN_LANGUAGE', 'Unknown template language'],
    notReceived: ['TEMPLATE_NOT_RECEIVED', 'No file received'],
    empty: ['TEMPLATE_EMPTY', 'The template body is empty'],
    tooLarge: ['TEMPLATE_TOO_LARGE', 'The template body is too large'],
    notText: ['TEMPLATE_NOT_TEXT', 'The template body is not valid UTF-8 text'],
    notHtml: ['TEMPLATE_NOT_HTML', 'The template body is not HTML'],
    forbiddenMarkup: [
        'TEMPLATE_FORBIDDEN_MARKUP',
        'The template body contains markup that is not allowed',
    ],
    malformedPlaceholder: ['TEMPLATE_MALFORMED_PLACEHOLDER', 'A placeholder is not well formed'],
    unknownPlaceholder: ['TEMPLATE_UNKNOWN_PLACEHOLDER', 'The template uses unknown placeholders'],
    valueMissing: ['TEMPLATE_VALUE_MISSING', 'A placeholder has no value'],
    notFound: ['TEMPLATE_NOT_FOUND', 'No template of this kind is uploaded'],
    notApproved: ['TEMPLATE_NOT_APPROVED', 'The template is not approved'],
    hashRequired: ['TEMPLATE_HASH_REQUIRED', 'The hash of the body that was read is required'],
    changed: ['TEMPLATE_CHANGED', 'The template body changed since it was read'],
} as const;

export type TemplateRefusal = keyof typeof TEMPLATE_ERRORS;

export class TemplateError extends I18nError {
    constructor(reason: TemplateRefusal, names: string[] = [], maxBytes?: number) {
        const [code, message] = TEMPLATE_ERRORS[reason];
        super(names.length ? `${message}: ${names.join(', ')}` : message, {}, code);
        if (names.length) this.extensions.names = names;
        if (maxBytes !== undefined) this.extensions.maxBytes = maxBytes;
    }
}
