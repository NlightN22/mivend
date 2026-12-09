import { i18n } from '../../i18n';

export interface AmendmentChange {
    field: string;
    before: string | null;
    after: string | null;
}

const show = (value: unknown): string | null =>
    value === null || value === undefined || value === '' ? null : String(value);

// A key is a contract field, or `commitment.<number>.<field>` for a commitment change; unknown keys stay as written.
export function fieldLabel(key: string): string {
    const parts = key.split('.');
    const field = parts[parts.length - 1];
    const own = `contracts.terms.${field}`;
    const label = i18n.global.te(own) ? i18n.global.t(own) : field;
    return parts[0] === 'commitment' && parts.length === 3
        ? `${i18n.global.t('contracts.commitments.number', { number: parts[1] })}: ${label}`
        : label;
}

export function amendmentChanges(
    before: Record<string, unknown> | null,
    after: Record<string, unknown> | null,
): AmendmentChange[] {
    const b = before ?? {};
    const a = after ?? {};
    return [...new Set([...Object.keys(b), ...Object.keys(a)])].map(key => ({
        field: fieldLabel(key),
        before: show(b[key]),
        after: show(a[key]),
    }));
}
