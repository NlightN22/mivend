import { contractFieldLabel, contractFieldValue } from '../../utils/contractFieldText';

export interface AmendmentChange {
    field: string;
    before: string | null;
    after: string | null;
}

export const fieldLabel = contractFieldLabel;

export function amendmentChanges(
    before: Record<string, unknown> | null,
    after: Record<string, unknown> | null,
): AmendmentChange[] {
    const b = before ?? {};
    const a = after ?? {};
    return [...new Set([...Object.keys(b), ...Object.keys(a)])].map(key => ({
        field: contractFieldLabel(key),
        before: contractFieldValue(key, b[key]),
        after: contractFieldValue(key, a[key]),
    }));
}
