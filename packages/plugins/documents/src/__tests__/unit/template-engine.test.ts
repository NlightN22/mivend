import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
    MAX_TEMPLATE_BYTES,
    renderTemplate,
    validateTemplateBody,
} from '../../templates/template-engine';
import { TEMPLATE_KINDS } from '../../templates/template-kinds';

const KIND = 'rebate-agreement-supplement';
const SAMPLE = readFileSync(join(__dirname, '../fixtures/supplement-sample.html'), 'utf8');
const VALUES = {
    agreementNumber: '1001',
    agreementDate: '2027-01-01',
    periodFrom: '2027-01-01',
    periodTo: '2027-12-31',
    settlementInterval: 'quarter',
    organizationLegalName: 'Example Seller',
    organizationTaxId: '0000000000',
    organizationAddress: 'Example Street 1',
    partnerName: 'Example Partner',
    partnerTaxId: '1111111111',
    currency: 'EUR',
    scaleMethodTextRu: 'Example wording',
    scaleMethodTextEn: 'Example wording',
    rateScaleRows: {
        rows: [
            ['1000.00', '2'],
            ['5000.00', '3.5'],
        ],
    },
};

const refusal = (work: () => unknown): { code: string; names?: string[] } => {
    try {
        work();
    } catch (e) {
        const x = e as { extensions: { code: string; names?: string[] } };
        return { code: x.extensions.code, names: x.extensions.names };
    }
    throw new Error('did not throw');
};

describe('validateTemplateBody', () => {
    it('accepts the neutral sample and every code of the registry', () => {
        expect(() => validateTemplateBody(KIND, SAMPLE)).not.toThrow();
        const all = TEMPLATE_KINDS[0].placeholders.map(p => `{{${p.code}}}`).join(' ');
        expect(() => validateTemplateBody(KIND, `<p>${all}</p>`)).not.toThrow();
    });

    it('names every unknown placeholder, once', () => {
        expect(
            refusal(() =>
                validateTemplateBody(
                    KIND,
                    '<p>{{agreementNumber}} {{nope}} {{nope}} {{other}}</p>',
                ),
            ),
        ).toEqual({ code: 'TEMPLATE_UNKNOWN_PLACEHOLDER', names: ['nope', 'other'] });
    });

    it.each([
        ['unknown kind', 'no-such-kind', '<p>x</p>', 'TEMPLATE_UNKNOWN_KIND'],
        ['empty', KIND, '  \n', 'TEMPLATE_EMPTY'],
        ['plain text', KIND, 'just words', 'TEMPLATE_NOT_HTML'],
        ['script', KIND, '<p>x</p><script>1</script>', 'TEMPLATE_FORBIDDEN_MARKUP'],
        ['event handler', KIND, '<p onclick="x()">x</p>', 'TEMPLATE_FORBIDDEN_MARKUP'],
        ['slash event handler', KIND, '<img/onerror=alert(1) src=x>', 'TEMPLATE_FORBIDDEN_MARKUP'],
        ['svg slash onload', KIND, '<svg/onload=alert(1)></svg>', 'TEMPLATE_FORBIDDEN_MARKUP'],
        [
            'meta refresh',
            KIND,
            '<meta http-equiv=refresh content="0;url=x"><p>x</p>',
            'TEMPLATE_FORBIDDEN_MARKUP',
        ],
        [
            'style import',
            KIND,
            '<style>@import "x.css";</style><p>x</p>',
            'TEMPLATE_FORBIDDEN_MARKUP',
        ],
        [
            'style url',
            KIND,
            '<style>p{background:url(http://x/a.png)}</style><p>x</p>',
            'TEMPLATE_FORBIDDEN_MARKUP',
        ],
        [
            'style attribute url',
            KIND,
            '<p style="background:url(\'file:///etc/hostname\')">x</p>',
            'TEMPLATE_FORBIDDEN_MARKUP',
        ],
        ['unbalanced braces', KIND, '<p>{{agreementNumber}</p>', 'TEMPLATE_MALFORMED_PLACEHOLDER'],
        ['too large', KIND, `<p>${'a'.repeat(MAX_TEMPLATE_BYTES)}</p>`, 'TEMPLATE_TOO_LARGE'],
    ])('refuses %s', (_name, kind, html, code) => {
        expect(refusal(() => validateTemplateBody(kind, html)).code).toBe(code);
    });
});

describe('validateTemplateBody allowances', () => {
    it('accepts a data: url in a style', () => {
        expect(() =>
            validateTemplateBody(
                KIND,
                '<style>p{background:url(data:image/png;base64,AA==)}</style><p>x</p>',
            ),
        ).not.toThrow();
    });
});

describe('renderTemplate', () => {
    it('fills text and builds the rows of the scale', () => {
        const out = renderTemplate(KIND, SAMPLE, VALUES);
        expect(out).toContain('Supplement No. 1001');
        expect(out).toContain(
            '<tr><td>1000.00</td><td>2</td></tr><tr><td>5000.00</td><td>3.5</td></tr>',
        );
        expect(out).not.toContain('{{');
    });

    it('escapes values, in text and in row cells', () => {
        const out = renderTemplate(KIND, SAMPLE, {
            ...VALUES,
            partnerName: '<b>"A" & \'B\'</b>',
            rateScaleRows: { rows: [['<i>1</i>', '&']] },
        });
        expect(out).toContain('&lt;b&gt;&quot;A&quot; &amp; &#39;B&#39;&lt;/b&gt;');
        expect(out).toContain('<tr><td>&lt;i&gt;1&lt;/i&gt;</td><td>&amp;</td></tr>');
        expect(out).not.toContain('<b>');
    });

    it('does not interpret a placeholder inside a value', () => {
        const out = renderTemplate(KIND, '<p>{{partnerName}} {{partnerTaxId}}</p>', {
            partnerName: '{{partnerTaxId}}',
            partnerTaxId: '7',
        });
        expect(out).toBe('<p>{{partnerTaxId}} 7</p>');
    });

    it('refuses a placeholder without a value, never rendering an empty string', () => {
        expect(
            refusal(() => renderTemplate(KIND, SAMPLE, { ...VALUES, partnerName: undefined })),
        ).toEqual({
            code: 'TEMPLATE_VALUE_MISSING',
            names: ['partnerName'],
        });
        for (const empty of ['', '   ', null]) {
            expect(
                refusal(() => renderTemplate(KIND, SAMPLE, { ...VALUES, partnerTaxId: empty }))
                    .names,
            ).toEqual(['partnerTaxId']);
        }
    });

    it('prints a dash for an empty optional placeholder and still refuses an empty required one by name', () => {
        const body =
            '<p>{{organizationEdoId}} {{counterpartyEdoId}} {{counterpartyKpp}} {{counterpartyEmail}}</p>';
        const values = {
            organizationEdoId: '',
            counterpartyEdoId: null,
            counterpartyKpp: '  ',
            counterpartyEmail: 'buyer@example.test',
        };
        expect(renderTemplate('contract-framework', body, values)).toBe(
            '<p>— — — buyer@example.test</p>',
        );
        expect(
            refusal(() =>
                renderTemplate('contract-framework', body, { ...values, counterpartyEmail: '' }),
            ).names,
        ).toEqual(['counterpartyEmail']);
        expect(
            renderTemplate('contract-framework', body, { ...values, counterpartyKpp: '770101001' }),
        ).toBe('<p>— — 770101001 buyer@example.test</p>');
    });

    it('refuses an empty rows placeholder and names every missing value', () => {
        expect(
            refusal(() =>
                renderTemplate(KIND, SAMPLE, {
                    ...VALUES,
                    rateScaleRows: { rows: [] },
                    currency: undefined,
                }),
            ).names,
        ).toEqual(['currency', 'rateScaleRows']);
    });

    it('needs no value for a placeholder the body does not use', () => {
        expect(renderTemplate(KIND, '<p>{{currency}}</p>', { currency: 'EUR' })).toBe('<p>EUR</p>');
    });
});
