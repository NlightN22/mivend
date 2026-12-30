import { describe, expect, it } from 'vitest';

import { CONTRACT_FORM_KIND_CODES } from '../../contract-forms/contract-form-kinds';
import { renderTemplate, validateTemplateBody } from '../../templates/template-engine';
import { findTemplateKind, TEMPLATE_KINDS } from '../../templates/template-kinds';

// A neutral body generated from the declared placeholders; the real blank is uploaded through the portal.
function sampleBody(kind: string): string {
    const items = (findTemplateKind(kind)?.placeholders ?? []).map(p =>
        p.kind === 'rows' ? `<table><tbody>{{${p.code}}}</tbody></table>` : `<p>{{${p.code}}}</p>`,
    );
    return `<html><body>${items.join('')}</body></html>`;
}

describe('contract form template kinds', () => {
    it('are registered once each with unique placeholder codes', () => {
        const kinds = TEMPLATE_KINDS.map(k => k.kind);
        expect(new Set(kinds).size).toBe(kinds.length);
        for (const kind of CONTRACT_FORM_KIND_CODES) {
            const codes = findTemplateKind(kind)?.placeholders.map(p => p.code) ?? [];
            expect(codes.length, kind).toBeGreaterThan(0);
            expect(new Set(codes).size, kind).toBe(codes.length);
        }
    });

    it('accept a body that uses every placeholder and render it once all values are given', () => {
        for (const kind of CONTRACT_FORM_KIND_CODES) {
            const body = sampleBody(kind);
            validateTemplateBody(kind, body);
            const values = Object.fromEntries(
                (findTemplateKind(kind)?.placeholders ?? []).map(p => [
                    p.code,
                    p.kind === 'rows' ? { rows: [['a', 'b']] } : `<${p.code}>`,
                ]),
            );
            const html = renderTemplate(kind, body, values);
            expect(html, kind).not.toContain('{{');
            expect(html, kind).toContain('&lt;documentNumber&gt;');
        }
    });

    it('refuse to print while one value is empty, naming it', () => {
        for (const kind of CONTRACT_FORM_KIND_CODES) {
            const values = Object.fromEntries(
                (findTemplateKind(kind)?.placeholders ?? []).map(p => [
                    p.code,
                    p.kind === 'rows' ? { rows: [['a']] } : 'x',
                ]),
            );
            values.documentNumber = null as never;
            expect(() => renderTemplate(kind, sampleBody(kind), values), kind).toThrow(
                /documentNumber/,
            );
        }
    });
});
