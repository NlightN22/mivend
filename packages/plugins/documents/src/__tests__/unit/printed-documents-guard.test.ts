import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
    REBATE_ACCRUAL_REPORT_KIND,
    REBATE_AGREEMENT_ANNEX_KIND,
    REBATE_AGREEMENT_SUPPLEMENT_KIND,
    SPECIAL_TERMS_COMMITMENT_FORM_KIND,
} from '@mivend/plugin-rebate';

import { CONTRACT_FORM_KIND_CODES } from '../../contract-forms/contract-form-kinds';
import { TEMPLATE_KINDS } from '../../templates/template-kinds';

// Every template kind is an issued print: an entity with the record columns, and one renderer that puts the QR on the page.
const PLUGINS = resolve(__dirname, '../../../..');
const ENTITY_OF_KIND: Record<string, string> = {
    [REBATE_AGREEMENT_SUPPLEMENT_KIND]: 'rebate/src/entities/rebate-agreement-document.entity.ts',
    [REBATE_AGREEMENT_ANNEX_KIND]: 'rebate/src/entities/rebate-agreement-document.entity.ts',
    [REBATE_ACCRUAL_REPORT_KIND]: 'rebate/src/entities/rebate-agreement-document.entity.ts',
    [SPECIAL_TERMS_COMMITMENT_FORM_KIND]:
        'price-entry/src/special-terms-form/special-terms-form.entity.ts',
    ...Object.fromEntries(
        CONTRACT_FORM_KIND_CODES.map(kind => [
            kind,
            'documents/src/contract-forms/contract-document.entity.ts',
        ]),
    ),
};
const RECORD_COLUMNS = [
    'extends UuidEntity',
    'number',
    'fileKey',
    'language',
    'bodySha256',
    'contentSha256',
];
const RENDERER = 'documents/src/templates/document-template-pdf.service.ts';

function sources(dir: string): string[] {
    return readdirSync(dir).flatMap(name => {
        if (name === 'node_modules' || name === 'dist' || name === '__tests__') return [];
        const path = join(dir, name);
        if (statSync(path).isDirectory()) return sources(path);
        return path.endsWith('.ts') && !path.endsWith('.d.ts') ? [path] : [];
    });
}

describe('printed documents (skill printed-documents)', () => {
    it.each(TEMPLATE_KINDS.map(k => k.kind))(
        'kind %s has an issued-document entity with the record columns',
        kind => {
            const file = ENTITY_OF_KIND[kind];
            expect(
                file,
                `register ${kind} in ENTITY_OF_KIND and give it an issued-document entity`,
            ).toBeDefined();
            const source = readFileSync(join(PLUGINS, file), 'utf8');
            for (const column of RECORD_COLUMNS)
                expect(source, `${file} lacks ${column}`).toContain(column);
        },
    );

    it('prints a template body only through the renderer that adds the QR', () => {
        const callers = sources(PLUGINS)
            .filter(path => readFileSync(path, 'utf8').includes('renderUntrustedPdf('))
            .map(path => path.slice(PLUGINS.length + 1))
            .sort();
        expect(callers).toEqual([RENDERER, 'documents/src/pdf/pdf-browser.service.ts'].sort());
        expect(readFileSync(join(PLUGINS, RENDERER), 'utf8')).toContain('qrFooterTemplate(');
    });

    it('has no way to print a kind without an issued identity', () => {
        const renderer = readFileSync(join(PLUGINS, RENDERER), 'utf8');
        expect(renderer).not.toMatch(/async renderPdf\(/);
        expect(renderer).toMatch(/identity: IssuedPrintIdentity/);
    });
});
