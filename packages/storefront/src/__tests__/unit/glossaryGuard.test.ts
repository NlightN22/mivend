import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import enMessages from '../../i18n/en';
import ruMessages from '../../i18n/ru';
import { GLOSSARY_TERMS } from '../../utils/glossaryTerms';

const pagesDir = join(__dirname, '../../pages');
// Sign-in, errors, legal text, the home page and detail or result screens have no entity title of their own.
const EXEMPT = new Set([
    'acting/ActingEntryPage.vue',
    'auth/ConfirmEmailPage.vue',
    'auth/LegalConsentPage.vue',
    'auth/LoginPage.vue',
    'auth/SetPasswordPage.vue',
    'auth/TwoFactorRecoveryPage.vue',
    'catalog/ProductPage.vue',
    'checkout/OrderCreatedPage.vue',
    'checkout/PaymentResultPage.vue',
    'checkout/PaymentStubPage.vue',
    'error/AccessDeniedPage.vue',
    'error/NotFoundPage.vue',
    'home/HomePage.vue',
    'legal/LegalDocumentPage.vue',
    'orders/OrderDetailPage.vue',
    'proforma-invoices/ProformaInvoiceDetailPage.vue',
    'proforma-invoices/ProformaInvoicePayPage.vue',
    'terms/TermsPage.vue',
    'account/AccountPage.vue',
]);
const files = readdirSync(pagesDir, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .flatMap(d =>
        readdirSync(join(pagesDir, d.name))
            .filter(f => f.endsWith('Page.vue'))
            .map(f => `${d.name}/${f}`),
    )
    .filter(f => !EXEMPT.has(f));

describe('storefront help hints standard', () => {
    it.each([
        ['en', enMessages],
        ['ru', ruMessages],
    ] as const)('has every field for every code in %s', (_lang, messages) => {
        const glossary = (
            messages as unknown as { glossary: Record<string, Record<string, string>> }
        ).glossary;
        for (const code of GLOSSARY_TERMS) {
            for (const key of ['name', 'short', 'purpose', 'how']) {
                expect(glossary[code]?.[key], `${code}.${key}`).toBeTruthy();
            }
        }
        expect(
            Object.keys(glossary)
                .filter(k => k !== 'ask')
                .sort(),
        ).toEqual([...GLOSSARY_TERMS].sort());
    });

    it.each(files)('the title of %s carries a hint', file => {
        const source = readFileSync(join(pagesDir, file), 'utf8');
        if (!source.includes('<h1')) return;
        expect(source, `${file} has a title without a glossary hint`).toContain('<GlossaryHint');
    });
});
