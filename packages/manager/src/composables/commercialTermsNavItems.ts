import type { AppMobileSheetItem, AppSidebarItem } from '@mivend/ui-kit';
import { visibleCommercialTermsTabs } from '../api/commercialTerms';

type Translate = (key: string) => string;

// Two sidebar groups: the working pages, then the configuration of the terms.
export function commercialTermsNavItems(
    has: (permission: string) => boolean,
    t: Translate,
): AppSidebarItem[] {
    const tabs = visibleCommercialTermsTabs(has);
    const group = (label: string, icon: string, own: typeof tabs): AppSidebarItem[] =>
        own.length === 0
            ? []
            : [
                  {
                      label,
                      icon,
                      children: own.map(tab => ({
                          label: t(tab.labelKey),
                          path: tab.path,
                          icon: tab.icon,
                      })),
                  },
              ];
    return [
        ...group(
            t('shell.nav.commercialTerms'),
            'commercialTerms',
            tabs.filter(tab => tab.group !== 'configuration'),
        ),
        ...group(
            t('commercialTerms.groups.configuration'),
            'settings',
            tabs.filter(tab => tab.group === 'configuration'),
        ),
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
