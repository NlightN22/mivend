import { i18n } from '../i18n';

const t = (key: string): string => i18n.global.t(key);
const has = (key: string): boolean => i18n.global.te(key);

// A key is a contract field, a commitment field, or `commitment.<number>.<field>` inside an amendment.
export function contractFieldLabel(key: string): string {
    const parts = key.split('.');
    const field = parts[parts.length - 1];
    const own = [`contracts.commitments.fields.${field}`, `contracts.terms.${field}`].find(has);
    const label = own ? t(own) : field;
    return parts[0] === 'commitment' && parts.length === 3
        ? `${i18n.global.t('contracts.commitments.number', { number: parts[1] })}: ${label}`
        : label;
}

const CODED: Record<string, string> = {
    kind: 'contracts.commitments.kind',
    scope: 'contracts.commitments.scope',
    mode: 'contracts.commitments.mode',
    settlementMode: 'contracts.terms.settlementModes',
};

// Codes and booleans are translated on the client; anything else is shown as stored.
export function contractFieldValue(key: string, value: unknown): string | null {
    if (value === null || value === undefined || value === '') return null;
    const field = key.split('.').pop() ?? key;
    if (typeof value === 'boolean' || value === 'true' || value === 'false') {
        return t(`contracts.card.${value === true || value === 'true' ? 'yes' : 'no'}`);
    }
    const prefix = CODED[field];
    if (prefix && has(`${prefix}.${String(value)}`)) return t(`${prefix}.${String(value)}`);
    return String(value);
}
