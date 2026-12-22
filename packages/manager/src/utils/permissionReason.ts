export interface ReasonTranslator {
    t: (key: string, named?: Record<string, unknown>) => string;
    te: (key: string) => boolean;
}

// Names the missing rights for people (translated label, the code when none exists) inside the shared sentence.
// "any" reads "one of A or B", "all" reads "A and B".
export function permissionReason(
    i18n: ReasonTranslator,
    rights: readonly string[],
    mode: 'any' | 'all' = 'any',
): string {
    const label = (right: string): string =>
        i18n.te(`access.rights.${right}`) ? i18n.t(`access.rights.${right}`) : right;
    const joined = rights.map(label).join(i18n.t(mode === 'any' ? 'access.or' : 'access.and'));
    return i18n.t(rights.length > 1 && mode === 'any' ? 'access.noRightAny' : 'access.noRight', {
        rights: joined,
    });
}
