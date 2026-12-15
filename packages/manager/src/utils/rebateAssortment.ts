import type { RebateAssortmentInput } from '../api/generated/graphql';

export const ASSORTMENT_METRIC = 'assortment';
export const MAX_ASSORTMENT_ITEMS = 30;
export const ASSORTMENT_KINDS = ['product', 'brand', 'category'] as const;

export type AssortmentKind = (typeof ASSORTMENT_KINDS)[number];

export interface AssortmentFormItem {
    kind: string;
    // A newly picked item carries the entity id, one read from the document its ERP id.
    entityId: string | null;
    erpId: string | null;
    name: string;
}

export interface AssortmentForm {
    target: string;
    items: AssortmentFormItem[];
}

export const emptyAssortment = (): AssortmentForm => ({ target: '', items: [] });

const toCount = (text: string): number | null => (/^\d+$/.test(text.trim()) ? Number(text) : null);

export const itemKey = (item: AssortmentFormItem): string =>
    `${item.kind}:${item.entityId ?? ''}:${item.erpId ?? ''}`;

export function assortmentFormFrom(
    document:
        | { target: number; items: Array<{ kind: string; erpId: string; name: string }> }
        | null
        | undefined,
): AssortmentForm {
    if (!document) return emptyAssortment();
    return {
        target: String(document.target),
        items: document.items.map(i => ({ ...i, entityId: null })),
    };
}

export function assortmentToInput(form: AssortmentForm): RebateAssortmentInput {
    return {
        target: toCount(form.target) ?? 0,
        items: form.items.map(({ kind, entityId, erpId }) =>
            entityId ? { kind, entityId } : { kind, erpId },
        ),
    };
}

// What the person has to fill before the server is asked; it judges the rest.
export function assortmentInputIssues(
    form: AssortmentForm,
): Array<{ field: string; code: string }> {
    const issues: Array<{ field: string; code: string }> = [];
    if (form.items.length === 0) issues.push({ field: 'assortmentItems', code: 'REQUIRED' });
    if (!form.target.trim()) issues.push({ field: 'assortmentTarget', code: 'REQUIRED' });
    else if (toCount(form.target) === null) {
        issues.push({ field: 'assortmentTarget', code: 'ASSORTMENT_TARGET_INVALID' });
    }
    return issues;
}
