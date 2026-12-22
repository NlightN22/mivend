import { describe, expect, it } from 'vitest';
import {
    COMMERCIAL_SETUP_TABS,
    COMMERCIAL_TERMS_TABS,
    isCommercialSetupPath,
    visibleCommercialSetupTabs,
    commercialTermsHome,
    commercialTermsCreateEntries,
    visibleCommercialTermsTabs,
} from '../../api/commercialTerms';
import {
    commercialTermsNavItems,
    commercialTermsSheetItems,
} from '../../composables/commercialTermsNavItems';

const t = (key: string): string => key;
const none = (): boolean => false;
const only =
    (...rights: string[]) =>
    (right: string): boolean =>
        rights.includes(right);

describe('the Commercial terms section', () => {
    it('is hidden without a right to any of its pages', () => {
        expect(visibleCommercialTermsTabs(none)).toEqual([]);
        expect(commercialTermsNavItems(none, t)).toEqual([]);
        expect(commercialTermsSheetItems(none, t)).toEqual([]);
        expect(commercialTermsHome(none)).toBeNull();
    });

    it('shows the program list and one Setup entry to a holder of ReadRebate without partners', () => {
        const [group] = commercialTermsNavItems(only('ReadRebate'), t);
        expect(group.children?.map(c => c.path)).toEqual([
            '/commercial-terms',
            '/commercial-terms/rebate-programs',
            '/commercial-terms/templates',
        ]);
    });

    it('shows the overview, the rebate pages and Setup to a holder of ReadRebate', () => {
        const has = only('ReadRebate', 'ReadPartners');
        const [group] = commercialTermsNavItems(has, t);
        expect(group.label).toBe('shell.nav.commercialTerms');
        const paths = [
            '/commercial-terms',
            '/commercial-terms/rebates',
            '/commercial-terms/rebate-programs',
            '/commercial-terms/rebates/settlements',
            '/commercial-terms/templates',
        ];
        expect(group.children?.map(c => c.path)).toEqual(paths);
        expect(commercialTermsSheetItems(has, t).map(i => i.path)).toEqual(paths);
        expect(commercialTermsHome(has)).toBe('/commercial-terms');
    });

    it('shows special terms and marketing to a holder of ReadCatalog only', () => {
        expect(visibleCommercialTermsTabs(only('ReadCatalog')).map(tab => tab.key)).toEqual([
            'overview',
            'specialTerms',
            'marketing',
        ]);
    });

    it('has no own tab for the authority or the setup pages, only the Setup tab', () => {
        const keys = COMMERCIAL_TERMS_TABS.map(tab => tab.key);
        expect(keys).toContain('setup');
        for (const gone of ['authority', 'templates', 'limits', 'compatibility']) {
            expect(keys).not.toContain(gone);
        }
    });

    it('gates each Setup tab by the right its page needs', () => {
        const keys = (...r: string[]): string[] =>
            visibleCommercialSetupTabs(only(...r)).map(tab => tab.key);
        expect(keys('ReadRebate')).toEqual(['templates', 'metrics', 'authority', 'calculation']);
        expect(keys('ManageCommercialSettings')).toEqual([
            'templates',
            'metrics',
            'compatibility',
            'financial',
            'limits',
            'authority',
            'calculation',
        ]);
        expect(keys('ManageCommercialScope')).toEqual(['slices', 'scope']);
        expect(keys('ReadDocumentTemplate')).toEqual(['printTemplates']);
        expect(keys('ManageRebateAgreement')).toEqual([]);
    });

    it('opens the Setup tab on its first visible page and stays active on every one', () => {
        const has = only('ManageCommercialScope');
        const setup = visibleCommercialTermsTabs(has).find(tab => tab.key === 'setup');
        expect(setup?.path).toBe('/commercial-terms/slices');
        expect(commercialTermsHome(has)).toBe('/commercial-terms/slices');
        expect(visibleCommercialTermsTabs(has).map(tab => tab.key)).toEqual(['setup']);
        for (const tab of COMMERCIAL_SETUP_TABS) {
            expect(isCommercialSetupPath(tab.path)).toBe(true);
        }
        expect(isCommercialSetupPath('/commercial-terms/templates/abc')).toBe(true);
        expect(isCommercialSetupPath('/commercial-terms/rebates')).toBe(false);
    });

    it('keeps one Setup entry in the menu for a setup-only right', () => {
        const has = only('ManageCommercialSettings');
        expect(visibleCommercialTermsTabs(has).map(tab => tab.key)).toEqual(['setup']);
        const groups = commercialTermsNavItems(has, t);
        expect(groups.map(g => g.children?.length)).toEqual([1]);
    });

    it('lists every create entry and disables the ones without the right', () => {
        const allowed = (has: (p: string) => boolean): string[] =>
            commercialTermsCreateEntries(has)
                .filter(e => e.allowed)
                .map(e => e.path);
        expect(allowed(none)).toEqual([]);
        expect(commercialTermsCreateEntries(none).length).toBeGreaterThan(3);
        expect(allowed(only('ManageRebateAgreement'))).toEqual([
            '/commercial-terms/rebate-agreements/new',
        ]);
        expect(allowed(only('ManageRebateProgram'))).toEqual([
            '/commercial-terms/rebate-programs/new',
        ]);
        expect(allowed(only('ManageMarketingActivity'))).toEqual([
            '/commercial-terms/marketing/new',
        ]);
        expect(
            allowed(p => p === 'RequestDiscountGrantApproval' || p === 'ReadCounterparty'),
        ).toEqual(['/commercial-terms/special-terms/new']);
    });

    it('keeps every page key and path unique', () => {
        expect(new Set(COMMERCIAL_TERMS_TABS.map(tab => tab.key)).size).toBe(
            COMMERCIAL_TERMS_TABS.length,
        );
        expect(new Set(COMMERCIAL_TERMS_TABS.map(tab => tab.path)).size).toBe(
            COMMERCIAL_TERMS_TABS.length,
        );
    });
});
