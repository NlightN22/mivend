import type { AppMobileSheetItem, AppSidebarItem } from '@mivend/ui-kit';
import { visibleCommercialTermsTabs } from '../api/commercialTerms';

type Translate = (key: string) => string;

// One sidebar group; the setup pages are tabs of its one Setup entry.
export function commercialTermsNavItems(
    has: (permission: string) => boolean,
    t: Translate,
): AppSidebarItem[] {
    const tabs = visibleCommercialTermsTabs(has);
    if (tabs.length === 0) return [];
    return [
        {
            label: t('shell.nav.commercialTerms'),
            icon: 'commercialTerms',
            children: tabs.map(tab => ({ label: t(tab.labelKey), path: tab.path, icon: tab.icon })),
        },
    ];
}

export function commercialTermsSheetItems(
    has: (permission: string) => boolean,
    t: Translate,
): AppMobileSheetItem[] {
    return visibleCommercialTermsTabs(has).map(tab => ({
        key: `commercialTerms-${tab.key}`,
        label: t(tab.labelKey),
        path: tab.path,
    }));
}
