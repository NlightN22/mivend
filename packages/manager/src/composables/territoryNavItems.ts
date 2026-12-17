export interface TerritoryNavItem {
    key: string;
    label: string;
    path: string;
    icon: string;
}

// The territory entries, in the order people work; all sit behind the territory read right.
export function territoryNavItems(
    has: (permission: string) => boolean,
    t: (key: string) => string,
): TerritoryNavItem[] {
    if (!has('ReadTerritories')) return [];
    const item = (key: string, path: string, icon: string = key): TerritoryNavItem => ({
        key,
        label: t(`shell.nav.${key}`),
        path,
        icon,
    });
    return [
        item('territories', '/territories'),
        item('territoryCoverage', '/territory-coverage'),
        item('territoryProductCoverage', '/territory-product-coverage'),
        item('territoryGaps', '/territory-gaps', 'territoryProductCoverage'),
        item('territoryVacancies', '/territory-vacancies', 'territoryCoverage'),
        item('territoryDefects', '/territory-defects', 'territoryVacancies'),
        item('territoryConflicts', '/territory-conflicts', 'territoryGaps'),
    ];
}
