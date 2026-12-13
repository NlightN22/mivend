import { describe, expect, it } from 'vitest';
import {
    COMMERCIAL_TERMS_TABS,
    commercialTermsHome,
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

    it('shows the rebate pages to a holder of ReadRebate and opens on the agreements', () => {
        const has = only('ReadRebate');
        const [group] = commercialTermsNavItems(has, t);
        expect(group.label).toBe('shell.nav.commercialTerms');
        expect(group.children?.map(c => c.path)).toEqual([
            '/commercial-terms/rebates',
            '/commercial-terms/rebates/settlements',
        ]);
        expect(commercialTermsSheetItems(has, t).map(i => i.path)).toEqual(
            group.children?.map(c => c.path),
        );
        expect(commercialTermsHome(has)).toBe('/commercial-terms/rebates');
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
