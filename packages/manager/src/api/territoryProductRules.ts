import type {
    PreviewTerritoryProductRulesQuery,
    TerritoryProductRuleInput,
    TerritoryProductRulesQuery,
} from './generated/graphql';

export type TerritoryRuleItem = TerritoryProductRulesQuery['territoryProductRules'][number];
export type TerritoryRulesPreview =
    PreviewTerritoryProductRulesQuery['previewTerritoryProductRules'];
export type TerritoryRuleConflict = TerritoryRulesPreview['conflicts'][number];

export const MAX_RULES = 50;
export const MAX_EXPLICIT_PRODUCTS = 500;
export const MIN_NAME_PART = 3;

export interface RuleDraft {
    key: string;
    exclude: boolean;
    validTo: string;
    collectionIds: string[];
    manufacturerIds: string[];
    properties: string[][];
    namePart: string;
    productIds: string[];
}

export type RuleDraftIssue = 'empty' | 'namePartShort' | 'tooManyProducts' | 'periodInvalid';

let counter = 0;
const nextKey = (): string => `rule-${++counter}`;

export function emptyDraft(exclude = false): RuleDraft {
    return {
        key: nextKey(),
        exclude,
        validTo: '',
        collectionIds: [],
        manufacturerIds: [],
        properties: [],
        namePart: '',
        productIds: [],
    };
}

export function draftFromRule(rule: TerritoryRuleItem): RuleDraft {
    const f = rule.filter;
    return {
        key: nextKey(),
        exclude: rule.exclude,
        validTo: rule.validTo ?? '',
        collectionIds: f.collectionIds ?? [],
        manufacturerIds: f.manufacturerIds ?? [],
        properties: (f.properties ?? []).map(list => [...list]),
        namePart: f.namePart ?? '',
        productIds: f.productIds ?? [],
    };
}

const nonEmpty = <T>(list: T[]): T[] | undefined => (list.length ? list : undefined);

export function draftToInput(draft: RuleDraft): TerritoryProductRuleInput {
    const namePart = draft.namePart.trim();
    return {
        exclude: draft.exclude,
        validTo: draft.validTo || undefined,
        filter: {
            collectionIds: nonEmpty(draft.collectionIds),
            manufacturerIds: nonEmpty(draft.manufacturerIds),
            properties: nonEmpty(draft.properties.filter(list => list.length)),
            namePart: namePart || undefined,
            productIds: nonEmpty(draft.productIds),
        },
    };
}

export function draftIssue(draft: RuleDraft, validFrom: string): RuleDraftIssue | null {
    const namePart = draft.namePart.trim();
    if (namePart && namePart.length < MIN_NAME_PART) return 'namePartShort';
    if (draft.productIds.length > MAX_EXPLICIT_PRODUCTS) return 'tooManyProducts';
    if (draft.validTo && validFrom && draft.validTo <= validFrom) return 'periodInvalid';
    const input = draftToInput(draft).filter;
    return Object.values(input).every(v => v === undefined) ? 'empty' : null;
}

export type LimitState = 'ok' | 'products' | 'pairs' | 'both';

export function limitState(preview: TerritoryRulesPreview | null): LimitState {
    if (!preview) return 'ok';
    if (preview.overProductsLimit && preview.overPairsLimit) return 'both';
    if (preview.overProductsLimit) return 'products';
    return preview.overPairsLimit ? 'pairs' : 'ok';
}

export interface SaveGate {
    allowed: boolean;
    reason: 'ok' | 'issue' | 'tooManyRules' | 'limit' | 'conflicts' | 'pending' | 'confirm';
}

export function saveGate(
    drafts: RuleDraft[],
    validFrom: string,
    preview: TerritoryRulesPreview | null,
    previewPending: boolean,
    emptyConfirmed = true,
): SaveGate {
    if (drafts.length > MAX_RULES) return { allowed: false, reason: 'tooManyRules' };
    if (drafts.some(d => draftIssue(d, validFrom))) return { allowed: false, reason: 'issue' };
    if (drafts.length === 0 && !emptyConfirmed) return { allowed: false, reason: 'confirm' };
    if (previewPending || (drafts.length > 0 && !preview)) {
        return { allowed: false, reason: 'pending' };
    }
    if (limitState(preview) !== 'ok') return { allowed: false, reason: 'limit' };
    if (preview && preview.conflictCount > 0) return { allowed: false, reason: 'conflicts' };
    return { allowed: true, reason: 'ok' };
}

export const conflictOpen = (c: TerritoryRuleConflict): boolean => c.to === null;

export function serverMessage(error: unknown): string {
    return error instanceof Error ? error.message : '';
}
