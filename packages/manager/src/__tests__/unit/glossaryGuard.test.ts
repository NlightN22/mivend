import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import enGlossary from '../../i18n/en/glossary';
import ruGlossary from '../../i18n/ru/glossary';
import { GLOSSARY_TERMS } from '../../utils/glossaryTerms';

const pagesDir = join(__dirname, '../../pages');
// Pages whose title is not an entity or a screen of the work: sign-in, errors, the dashboard, partner and order cards (hint sits in their header components).
const EXEMPT = new Set([
    'auth/LoginPage.vue',
    'auth/SetPasswordPage.vue',
    'auth/OidcCallbackPage.vue',
    'auth/TwoFactorRecoveryPage.vue',
    'error/ComingSoonPage.vue',
    'error/NotFoundPage.vue',
    'error/NoAccessPage.vue',
    'dashboard/DashboardPage.vue',
    'partners/PartnerPage.vue',
    'orders/OrderDetailPage.vue',
    'payments/PaymentDetailPage.vue',
    'proforma-invoices/ProformaInvoiceDetailPage.vue',
    'sales-plans/SalesPlanDetailPage.vue',
    'territories/TerritoryPage.vue',
    'settings/PlanningModelDetailPage.vue',
    'partners/PartnerCommitmentPage.vue',
]);
const files = readdirSync(pagesDir, { withFileTypes: true })
    .filter(d => d.isDirectory())
    .flatMap(d =>
        readdirSync(join(pagesDir, d.name))
            .filter(f => f.endsWith('Page.vue'))
            .map(f => `${d.name}/${f}`),
    )
    .filter(f => !EXEMPT.has(f));

const CARD_HEADERS = [
    'order-detail/OrderHeader',
    'payment-detail/PaymentCardHeader',
    'proforma-detail/ProformaCardHeader',
    'sales-plans/SalesPlanHeader',
    'territories/TerritoryHeader',
    'partners/PartnerCardHeader',
    'contracts/ContractHeader',
];

describe('help hints standard', () => {
    it.each(CARD_HEADERS)('the card header %s carries a hint', header => {
        const source = readFileSync(join(pagesDir, '../components', `${header}.vue`), 'utf8');
        expect(source).toContain('<GlossaryHint');
    });

    it('has name, what it is, what it is for and how to work with it, in both languages, for every code', () => {
        for (const glossary of [enGlossary, ruGlossary] as Record<string, unknown>[]) {
            for (const code of GLOSSARY_TERMS) {
                const entry = glossary[code] as Record<string, string> | undefined;
                for (const key of ['name', 'short', 'purpose', 'how']) {
                    expect(entry?.[key], `${code}.${key}`).toBeTruthy();
                }
            }
        }
    });

    it('has no glossary text without a registered code', () => {
        for (const glossary of [enGlossary, ruGlossary]) {
            const codes = Object.keys(glossary).filter(k => k !== 'ask');
            expect(codes.sort()).toEqual([...GLOSSARY_TERMS].sort());
        }
    });

    it.each(files)('the title of %s carries a hint', file => {
        const source = readFileSync(join(pagesDir, file), 'utf8');
        const titled =
            source.includes('<CommercialTermsShell') ||
            source.includes('<ExchangePageShell') ||
            source.includes('<MvPageHeader') ||
            source.includes('<h1');
        if (!titled) return;
        const hinted =
            /<CommercialTermsShell[^>]*\bterm="/.test(source) ||
            /<ExchangePageShell[^>]*\bterm="/.test(source) ||
            source.includes('<GlossaryHint') ||
            source.includes('<PolicyHelp');
        expect(hinted, `${file} has a title without a glossary hint`).toBe(true);
    });
});
