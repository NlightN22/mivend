export interface AppSidebarItem {
    label: string;
    path?: string;
    icon?: string;
    badgeCount?: number;
    children?: AppSidebarItem[];
}

export function isPathActive(current: string, path: string): boolean {
    return current === path || (path !== '/' && current.startsWith(`${path}/`));
}

export function isGroupActive(current: string, group: AppSidebarItem): boolean {
    return (group.children ?? []).some(child => child.path && isPathActive(current, child.path));
}

export function groupBadgeCount(group: AppSidebarItem): number {
    return (group.children ?? []).reduce((sum, child) => sum + (child.badgeCount ?? 0), 0);
}

// A child is current unless a sibling matches the path more specifically (/partners vs /partners/defects).
export function isChildActive(
    current: string,
    child: AppSidebarItem,
    siblings: AppSidebarItem[],
): boolean {
    const path = child.path ?? '';
    if (!isPathActive(current, path)) return false;
    return !siblings.some(
        other =>
            other !== child &&
            other.path &&
            other.path.length > path.length &&
            isPathActive(current, other.path),
    );
}
