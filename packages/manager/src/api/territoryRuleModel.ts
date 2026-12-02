import { CONDITION_KINDS, type ConditionKind, type RuleDraft } from './territoryProductRules';

const FIELD: Record<ConditionKind, (d: RuleDraft) => boolean> = {
    groups: d => d.collectionIds.length > 0,
    brands: d => d.manufacturerIds.length > 0,
    properties: d => d.properties.some(list => list.length > 0),
    namePart: d => d.namePart.trim() !== '',
    products: d => d.productIds.length > 0,
};

export const isUsed = (d: RuleDraft, kind: ConditionKind): boolean => FIELD[kind](d);

// Used conditions plus the ones just added and still empty, in a fixed order.
export const shownKinds = (d: RuleDraft): ConditionKind[] =>
    CONDITION_KINDS.filter(kind => d.open.includes(kind) || isUsed(d, kind));

export const availableKinds = (d: RuleDraft): ConditionKind[] => {
    const shown = shownKinds(d);
    return CONDITION_KINDS.filter(kind => !shown.includes(kind));
};

export function addCondition(d: RuleDraft, kind: ConditionKind): RuleDraft {
    const open = d.open.includes(kind) ? d.open : [...d.open, kind];
    return { ...d, open, properties: kind === 'properties' ? [...d.properties, []] : d.properties };
}

export function removeCondition(d: RuleDraft, kind: ConditionKind): RuleDraft {
    const cleared: Partial<RuleDraft> = {
        groups: { collectionIds: [] },
        brands: { manufacturerIds: [] },
        properties: { properties: [] },
        namePart: { namePart: '' },
        products: { productIds: [] },
    }[kind];
    return { ...d, ...cleared, open: d.open.filter(k => k !== kind) };
}

export function splitBlocks(drafts: RuleDraft[]): { include: RuleDraft[]; exclude: RuleDraft[] } {
    return { include: drafts.filter(d => !d.exclude), exclude: drafts.filter(d => d.exclude) };
}

export const toggleCollapsed = (d: RuleDraft): RuleDraft => ({ ...d, collapsed: !d.collapsed });

export const replaceDraft = (drafts: RuleDraft[], next: RuleDraft): RuleDraft[] =>
    drafts.map(d => (d.key === next.key ? next : d));

export interface SummaryNames {
    collections: Record<string, string>;
    brands: Record<string, string>;
    products: Record<string, string>;
    valueName: (valueId: string) => string;
}

const SHOWN_NAMES = 3;

const clip = (names: string[], more: (n: number) => string): string =>
    names.length > SHOWN_NAMES
        ? `${names.slice(0, SHOWN_NAMES).join(', ')} ${more(names.length - SHOWN_NAMES)}`
        : names.join(', ');

// One line for a collapsed rule: `Kind: names` per used condition; no ids when a name is known.
export function ruleSummary(
    d: RuleDraft,
    names: SummaryNames,
    labels: Record<ConditionKind, string>,
    more: (n: number) => string,
): string {
    const named = (map: Record<string, string>, ids: string[]): string[] =>
        ids.map(id => map[id] ?? `#${id}`);
    const parts: Record<ConditionKind, string> = {
        groups: clip(named(names.collections, d.collectionIds), more),
        brands: clip(named(names.brands, d.manufacturerIds), more),
        properties: d.properties
            .filter(list => list.length)
            .map(list => clip(list.map(names.valueName), more))
            .join('; '),
        namePart: d.namePart.trim(),
        products: clip(named(names.products, d.productIds), more),
    };
    return CONDITION_KINDS.filter(kind => parts[kind])
        .map(kind => `${labels[kind]}: ${parts[kind]}`)
        .join(' · ');
}
