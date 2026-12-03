import type {
    PreviewTerritoryProductRulesQuery,
    TerritoryProductRuleInput,
    TerritoryTypedCharacteristicInput,
    TerritoryProductRulesQuery,
} from './generated/graphql';

export type TerritoryRuleItem = TerritoryProductRulesQuery['territoryProductRules'][number];
export type TerritoryRulesPreview =
    PreviewTerritoryProductRulesQuery['previewTerritoryProductRules'];
// The preview both kinds of range show; a controlled range adds the uncovered pairs and has no pairs or conflicts.
export type RangePreview = TerritoryRulesPreview & { uncoveredPairs?: number | null };
export type TerritoryRuleConflict = TerritoryRulesPreview['conflicts'][number];

export const MAX_RULES = 50;
export const MAX_EXPLICIT_PRODUCTS = 500;
export const MIN_NAME_PART = 3;

export const MAX_CHARACTERISTICS = 50;
export const CONDITION_KINDS = [
    'groups',
    'brands',
    'properties',
    'characteristics',
    'namePart',
    'products',
] as const;
export type ConditionKind = (typeof CONDITION_KINDS)[number];

// Numbers are kept as typed text until the rule is sent; `value` is the yes/no choice of a boolean key.
export interface CharacteristicDraft {
    key: string;
    kind: 'number' | 'boolean' | 'text' | '';
    contains: string;
    min: string;
    max: string;
    value: boolean | null;
}

export const emptyCharacteristic = (): CharacteristicDraft => ({
    key: '',
    kind: '',
    contains: '',
    min: '',
    max: '',
    value: null,
});

// `open` and `collapsed` are editor state only; they never reach the server input.
export interface RuleDraft {
    key: string;
    open: ConditionKind[];
    collapsed: boolean;
    exclude: boolean;
    validTo: string;
    collectionIds: string[];
    manufacturerIds: string[];
    properties: string[][];
    characteristics: CharacteristicDraft[];
    namePart: string;
    productIds: string[];
}

export type RuleDraftIssue =
    | 'empty'
    | 'namePartShort'
    | 'tooManyProducts'
    | 'periodInvalid'
    | 'characteristicInvalid';

let counter = 0;
const nextKey = (): string => `rule-${++counter}`;

export function emptyDraft(exclude = false): RuleDraft {
    return {
        key: nextKey(),
        open: [],
        collapsed: false,
        exclude,
        validTo: '',
        collectionIds: [],
        manufacturerIds: [],
        properties: [],
        characteristics: [],
        namePart: '',
        productIds: [],
    };
}

export function draftFromRule(rule: TerritoryRuleItem): RuleDraft {
    const f = rule.filter;
    const used: ConditionKind[] = [];
    if (f.collectionIds?.length) used.push('groups');
    if (f.manufacturerIds?.length) used.push('brands');
    if (f.properties?.length) used.push('properties');
    if (f.characteristics?.length) used.push('characteristics');
    if (f.namePart) used.push('namePart');
    if (f.productIds?.length) used.push('products');
    return {
        key: nextKey(),
        open: used,
        collapsed: true,
        exclude: rule.exclude,
        validTo: rule.validTo ?? '',
        collectionIds: f.collectionIds ?? [],
        manufacturerIds: f.manufacturerIds ?? [],
        properties: (f.properties ?? []).map(list => [...list]),
        characteristics: (f.characteristics ?? []).map(c => ({
            key: c.key,
            kind: c.kind as CharacteristicDraft['kind'],
            contains: c.contains ?? '',
            min: c.min == null ? '' : String(c.min),
            max: c.max == null ? '' : String(c.max),
            value: c.value ?? null,
        })),
        namePart: f.namePart ?? '',
        productIds: f.productIds ?? [],
    };
}

const bound = (text: string): number | undefined => {
    const trimmed = text.trim().replace(',', '.');
    return trimmed === '' ? undefined : Number(trimmed);
};

export function characteristicValid(c: CharacteristicDraft): boolean {
    if (!c.key || !c.kind) return false;
    if (c.kind === 'text') return c.contains.trim() !== '' && c.contains.trim().length <= 200;
    if (c.kind === 'boolean') return c.value !== null;
    const [min, max] = [bound(c.min), bound(c.max)];
    if (min === undefined && max === undefined) return false;
    if (
        (min !== undefined && !Number.isFinite(min)) ||
        (max !== undefined && !Number.isFinite(max))
    )
        return false;
    return min === undefined || max === undefined || min <= max;
}

const toCharacteristic = (c: CharacteristicDraft): TerritoryTypedCharacteristicInput => ({
    key: c.key,
    kind: c.kind,
    contains: c.kind === 'text' ? c.contains.trim() : undefined,
    min: c.kind === 'number' ? bound(c.min) : undefined,
    max: c.kind === 'number' ? bound(c.max) : undefined,
    value: c.kind === 'boolean' ? (c.value ?? undefined) : undefined,
});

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
            characteristics: nonEmpty(draft.characteristics.map(toCharacteristic)),
            namePart: namePart || undefined,
            productIds: nonEmpty(draft.productIds),
        },
    };
}

export function draftIssue(draft: RuleDraft, validFrom: string): RuleDraftIssue | null {
    const namePart = draft.namePart.trim();
    if (namePart && namePart.length < MIN_NAME_PART) return 'namePartShort';
    if (draft.productIds.length > MAX_EXPLICIT_PRODUCTS) return 'tooManyProducts';
    if (
        draft.characteristics.length > MAX_CHARACTERISTICS ||
        !draft.characteristics.every(characteristicValid)
    )
        return 'characteristicInvalid';
    if (draft.validTo && validFrom && draft.validTo <= validFrom) return 'periodInvalid';
    const input = draftToInput(draft).filter;
    return Object.values(input).every(v => v === undefined) ? 'empty' : null;
}

export type LimitState = 'ok' | 'products' | 'pairs' | 'both';

export function limitState(preview: RangePreview | null): LimitState {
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
    preview: RangePreview | null,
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
