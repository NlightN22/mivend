import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    SPECIAL_TERMS_COMMITMENT_FORM_KIND,
    SPECIAL_TERMS_FORM_CODES,
} from '@mivend/plugin-rebate';

import { renderTemplate, validateTemplateBody } from '../../templates/template-engine';
import { findTemplateKind } from '../../templates/template-kinds';

const SAMPLE = readFileSync(join(__dirname, '../fixtures/special-terms-form.html'), 'utf8');

describe('special terms commitments form template', () => {
    it('declares exactly the values the print fills in', () => {
        const kind = findTemplateKind(SPECIAL_TERMS_COMMITMENT_FORM_KIND);
        expect(kind?.placeholders.map(p => p.code).sort()).toEqual(
            [...SPECIAL_TERMS_FORM_CODES].sort(),
        );
    });

    it('accepts the sample blank and renders it once every value is given', () => {
        validateTemplateBody(SPECIAL_TERMS_COMMITMENT_FORM_KIND, SAMPLE);
        const values = Object.fromEntries(
            SPECIAL_TERMS_FORM_CODES.map(code => [code, `<${code}>`]),
        );
        const html = renderTemplate(SPECIAL_TERMS_COMMITMENT_FORM_KIND, SAMPLE, values);
        expect(html).toContain('&lt;documentNumber&gt;');
        expect(html).not.toContain('{{');
    });

    it('refuses to print when a value is missing', () => {
        expect(() => renderTemplate(SPECIAL_TERMS_COMMITMENT_FORM_KIND, SAMPLE, {})).toThrow();
    });
});
