import { describe, expect, it } from 'vitest';
import {
    COMMERCIAL_TERMS_TABS,
    commercialTermsHome,
    visibleCommercialTermsCreate,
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

    it('shows only the program list to a holder of ReadRebate without partners', () => {
        const [group] = commercialTermsNavItems(only('ReadRebate'), t);
        expect(group.children?.map(c => c.path)).toEqual([
            '/commercial-terms',
            '/commercial-terms/rebate-programs',
        ]);
    });

    it('shows the overview and the rebate pages to a holder of ReadRebate', () => {
        const has = only('ReadRebate', 'ReadPartners');
        const [group] = commercialTermsNavItems(has, t);
        expect(group.label).toBe('shell.nav.commercialTerms');
        expect(group.children?.map(c => c.path)).toEqual([
            '/commercial-terms',
            '/commercial-terms/rebates',
            '/commercial-terms/rebate-programs',
            '/commercial-terms/rebates/settlements',
        ]);
        expect(commercialTermsSheetItems(has, t).map(i => i.path)).toEqual([
            ...(group.children?.map(c => c.path) ?? []),
            '/commercial-terms/templates',
            '/commercial-terms/authority',
        ]);
        expect(commercialTermsHome(has)).toBe('/commercial-terms');
    });

    it('shows special terms and marketing to a holder of ReadCatalog only', () => {
        expect(visibleCommercialTermsTabs(only('ReadCatalog')).map(tab => tab.key)).toEqual([
            'overview',
            'specialTerms',
            'marketing',
        ]);
    });

    it('gates each configuration page by the right its query requires', () => {
        const keys = (...r: string[]): string[] =>
            visibleCommercialTermsTabs(only(...r))
                .filter(tab => tab.group === 'configuration')
                .map(tab => tab.key);
        expect(keys('ReadRebate')).toEqual(['templates', 'authority']);
        expect(keys('ManageCommercialSettings')).toEqual([
            'templates',
            'compatibility',
            'limits',
            'authority',
        ]);
        expect(keys('ManageCommercialScope')).toEqual(['scopeSlices', 'scopeBuilder']);
        expect(keys('ManageRebateAgreement')).toEqual([]);
    });

    it('opens on a configuration page and hides the overview for a setup-only right', () => {
        const has = only('ManageCommercialSettings');
        expect(visibleCommercialTermsTabs(has).map(tab => tab.key)).not.toContain('overview');
        expect(commercialTermsHome(has)).toBe('/commercial-terms/templates');
        const groups = commercialTermsNavItems(has, t);
        expect(groups.map(g => g.label)).toEqual(['commercialTerms.groups.configuration']);
    });

    it('offers the create entries by right', () => {
        expect(visibleCommercialTermsCreate(none)).toEqual([]);
        expect(
            visibleCommercialTermsCreate(only('ManageRebateAgreement')).map(e => e.path),
        ).toEqual(['/commercial-terms/rebate-agreements/new']);
        expect(visibleCommercialTermsCreate(only('ManageRebateProgram')).map(e => e.path)).toEqual([
            '/commercial-terms/rebate-programs/new',
        ]);
        expect(
            visibleCommercialTermsCreate(only('ManageMarketingActivity')).map(e => e.path),
        ).toEqual(['/commercial-terms/marketing/new']);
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
