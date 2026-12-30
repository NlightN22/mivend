import { findTemplateKind } from './template-kinds';
import { TemplateError } from './template-errors';

export const MAX_TEMPLATE_BYTES = 512 * 1024;

export interface TemplateRows {
    rows: string[][];
}

export type TemplateValue = string | TemplateRows;
export type TemplateValues = Record<string, TemplateValue | null | undefined>;

const PLACEHOLDER = /\{\{\s*([A-Za-z][A-Za-z0-9]*)\s*\}\}/g;
// Defense in depth only: the PDF render blocks scripts and every non-data request, which is the real barrier.
const FORBIDDEN_MARKUP = new RegExp(
    [
        String.raw`<\s*\/?\s*(script|iframe|object|embed|link|base|form)\b`,
        String.raw`[\s/"']on[a-z]+\s*=`,
        String.raw`javascript\s*:`,
        String.raw`<\s*meta\b[^>]*http-equiv\s*=\s*["']?\s*refresh`,
        String.raw`@import`,
        String.raw`url\s*\(\s*(?!["']?\s*data:)`,
    ].join('|'),
    'i',
);

export function escapeHtml(value: string): string {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function placeholderNames(html: string): string[] {
    return [...html.matchAll(PLACEHOLDER)].map(m => m[1]);
}

// Throws a TemplateError; returns nothing when the body can be stored for the kind.
export function validateTemplateBody(kind: string, html: string): void {
    const definition = findTemplateKind(kind);
    if (!definition) throw new TemplateError('unknownKind', [kind]);
    if (html.trim().length === 0) throw new TemplateError('empty');
    if (Buffer.byteLength(html, 'utf8') > MAX_TEMPLATE_BYTES)
        throw new TemplateError('tooLarge', [], MAX_TEMPLATE_BYTES);
    if (html.includes('\u0000')) throw new TemplateError('notText');
    if (!/<[a-zA-Z][^>]*>/.test(html)) throw new TemplateError('notHtml');
    if (FORBIDDEN_MARKUP.test(html)) throw new TemplateError('forbiddenMarkup');
    if (/\{\{|\}\}/.test(html.replace(PLACEHOLDER, '')))
        throw new TemplateError('malformedPlaceholder');
    const known = new Set(definition.placeholders.map(p => p.code));
    const unknown = [...new Set(placeholderNames(html).filter(n => !known.has(n)))];
    if (unknown.length) throw new TemplateError('unknownPlaceholder', unknown);
}

function rowsHtml(rows: string[][]): string {
    return rows
        .map(cells => `<tr>${cells.map(c => `<td>${escapeHtml(c)}</td>`).join('')}</tr>`)
        .join('');
}

// A used placeholder without a value is an error, never an empty string, unless it is optional (a dash); text is escaped, rows are built here.
export function renderTemplate(kind: string, html: string, values: TemplateValues): string {
    validateTemplateBody(kind, html);
    const definition = findTemplateKind(kind)!;
    const missing: string[] = [];
    const out = html.replace(PLACEHOLDER, (_all, name: string) => {
        const value = values[name];
        const isRows = definition.placeholders.find(p => p.code === name)?.kind === 'rows';
        if (isRows) {
            if (typeof value === 'object' && value !== null && value.rows.length > 0)
                return rowsHtml(value.rows);
        } else if (typeof value === 'string' && value.trim() !== '') {
            return escapeHtml(value);
        } else if (definition.placeholders.find(p => p.code === name)?.optional) {
            return '—';
        }
        if (!missing.includes(name)) missing.push(name);
        return '';
    });
    if (missing.length) throw new TemplateError('valueMissing', missing);
    return out;
}
