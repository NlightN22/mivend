import { describe, expect, it } from 'vitest';
import {
    draftFromRule,
    draftToInput,
    emptyDraft,
    type RuleDraft,
    type TerritoryRuleItem,
} from '../../api/territoryProductRules';
import {
    addCondition,
    availableKinds,
    removeCondition,
    replaceDraft,
    ruleSummary,
    shownKinds,
    splitBlocks,
    toggleCollapsed,
} from '../../api/territoryRuleModel';

const LABELS = {
    groups: 'Group',
    brands: 'Brand',
    properties: 'Property',
    characteristics: 'Characteristic',
    namePart: 'Name',
    products: 'Products',
};
const names = {
    collections: { '3': 'Lubricants' },
    brands: { '12': 'Maker One' },
    products: {},
    valueName: (id: string) => `SAE ${id}`,
    yes: 'Yes',
    no: 'No',
};
const more = (n: number): string => `+${n}`;
const stored = (over: Partial<TerritoryRuleItem['filter']> = {}): TerritoryRuleItem => ({
    id: '1',
    exclude: false,
    validFrom: '2026-12-01',
    validTo: null,
    filter: {
        collectionIds: null,
        manufacturerIds: null,
        properties: null,
        characteristics: null,
        namePart: null,
        productIds: null,
        ...over,
    },
});

describe('dynamic conditions', () => {
    it('shows only the used or just added conditions, in a fixed order', () => {
        const draft = draftFromRule(stored({ manufacturerIds: ['12'], namePart: 'bolt' }));
        expect(shownKinds(draft)).toEqual(['brands', 'namePart']);
        expect(availableKinds(draft)).toEqual([
            'groups',
            'properties',
            'characteristics',
            'products',
        ]);
        const added = addCondition(draft, 'groups');
        expect(shownKinds(added)).toEqual(['groups', 'brands', 'namePart']);
    });

    it('a new property condition starts with one empty property row', () => {
        expect(addCondition(emptyDraft(), 'properties').properties).toEqual([[]]);
    });

    it('removing a condition clears its values and hides it', () => {
        const draft = draftFromRule(stored({ collectionIds: ['3'], manufacturerIds: ['12'] }));
        const next = removeCondition(draft, 'brands');
        expect(next.manufacturerIds).toEqual([]);
        expect(shownKinds(next)).toEqual(['groups']);
    });
});

describe('blocks and collapse', () => {
    it('splits by the exclude flag keeping the order', () => {
        const a = emptyDraft();
        const b = emptyDraft(true);
        const c = emptyDraft();
        const { include, exclude } = splitBlocks([a, b, c]);
        expect(include.map(d => d.key)).toEqual([a.key, c.key]);
        expect(exclude.map(d => d.key)).toEqual([b.key]);
    });

    it('opens a new rule expanded and a stored one collapsed', () => {
        expect(emptyDraft().collapsed).toBe(false);
        expect(draftFromRule(stored({ manufacturerIds: ['1'] })).collapsed).toBe(true);
    });

    it('collapsing keeps the unsaved edits', () => {
        const edited: RuleDraft = { ...emptyDraft(), manufacturerIds: ['12'], namePart: 'oil' };
        const collapsed = toggleCollapsed(edited);
        expect(collapsed.collapsed).toBe(true);
        expect(toggleCollapsed(collapsed)).toMatchObject({
            manufacturerIds: ['12'],
            namePart: 'oil',
            collapsed: false,
        });
        expect(replaceDraft([edited], collapsed)[0].collapsed).toBe(true);
    });
});

describe('summary text', () => {
    it('names the values and clips a long list', () => {
        const draft: RuleDraft = {
            ...emptyDraft(),
            collectionIds: ['3'],
            manufacturerIds: ['12', '13', '14', '15', '16'],
            properties: [['5', '6'], []],
            namePart: ' bolt ',
        };
        expect(ruleSummary(draft, names, LABELS, more)).toBe(
            'Group: Lubricants · Brand: Maker One, #13, #14 +2 · Property: SAE 5, SAE 6 · Name: bolt',
        );
    });

    it('is empty for a rule without conditions', () => {
        expect(ruleSummary(emptyDraft(), names, LABELS, more)).toBe('');
    });
});

describe('input stays what the server expects', () => {
    it('the same stored rule gives the same input as before the redesign', () => {
        const rule = {
            ...stored({
                collectionIds: ['3'],
                manufacturerIds: ['12'],
                properties: [['5']],
                namePart: 'oil',
                productIds: ['7'],
            }),
            exclude: true,
            validTo: '2027-01-01',
        };
        const edited = toggleCollapsed(addCondition(draftFromRule(rule), 'groups'));
        const expected = {
            exclude: true,
            validTo: '2027-01-01',
            filter: {
                collectionIds: ['3'],
                manufacturerIds: ['12'],
                properties: [['5']],
                namePart: 'oil',
                productIds: ['7'],
            },
        };
        expect(draftToInput(draftFromRule(rule))).toEqual(expected);
        expect(draftToInput(edited)).toEqual(expected);
    });
});
