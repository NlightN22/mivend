export interface ReasonTranslator {
    t: (key: string, named?: Record<string, unknown>) => string;
    te: (key: string) => boolean;
}

// Names the missing rights for people (translated label, the code when none exists) inside the shared sentence.
export function permissionReason(i18n: ReasonTranslator, rights: readonly string[]): string {
    const label = (right: string): string =>
        i18n.te(`access.rights.${right}`) ? i18n.t(`access.rights.${right}`) : right;
    return i18n.t('access.noRight', { rights: rights.map(label).join(', ') });
}
