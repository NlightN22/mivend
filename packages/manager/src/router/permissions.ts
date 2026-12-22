interface PermissionHolder {
    hasPermission: (name: string) => boolean;
}

// A route may need any one of a list, and every one of another list.
export function isMissingPermission(
    meta: { requiresAnyPermission?: unknown; requiresAllPermissions?: unknown },
    auth: PermissionHolder,
): boolean {
    const any = meta.requiresAnyPermission;
    const all = meta.requiresAllPermissions;
    return (
        (Array.isArray(any) && !any.some(name => auth.hasPermission(String(name)))) ||
        (Array.isArray(all) && !all.every(name => auth.hasPermission(String(name))))
    );
}

// The no-access page names the rights the route asks for and where the user came from.
export function missingRightsQuery(
    meta: { requiresAnyPermission?: unknown; requiresAllPermissions?: unknown },
    from: string,
): Record<string, string> {
    const join = (value: unknown): string => (Array.isArray(value) ? value.join(',') : '');
    return {
        from,
        any: join(meta.requiresAnyPermission),
        all: join(meta.requiresAllPermissions),
    };
}
