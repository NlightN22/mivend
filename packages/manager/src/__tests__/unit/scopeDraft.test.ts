import { describe, expect, it } from 'vitest';
import {
    draftIssue,
    emptyDraft,
    fitsSimple,
    newRow,
    rowValue,
    toTree,
    withSimpleValues,
    type DraftRow,
    type ScopeDraft,
} from '../../utils/scopeDraft';
import { fromTree, storedIds, withLabels } from '../../utils/scopeTreeRead';

const brand = (operator = 'in'): DraftRow => ({
    ...newRow('product.brand', operator),
    values: [{ id: '7', label: 'Brand A' }],
});
const draft = (part: Partial<ScopeDraft>): ScopeDraft => ({ ...emptyDraft(), ...part });

describe('an empty scope never means unlimited', () => {
    it('a new draft has no tree until a coverage is chosen', () => {
        expect(draftIssue(emptyDraft())).toBe('coverage');
        expect(toTree(emptyDraft())).toBeNull();
    });

    it('conditions without an included condition are refused, exclusions alone too', () => {
        expect(draftIssue(draft({ coverage: 'conditions' }))).toBe('empty');
        expect(draftIssue(draft({ coverage: 'conditions', exclusions: [brand()] }))).toBe('empty');
    });

    it('"everything" is sent as the explicit all criterion and keeps the exclusions', () => {
        const tree = toTree(draft({ coverage: 'all', rows: [brand()], exclusions: [brand()] }));
        expect(tree?.criteria).toEqual([
            { sliceKey: 'all', operator: 'all', value: null, exclude: false },
            { sliceKey: 'product.brand', operator: 'in', value: ['7'], exclude: true },
        ]);
    });
});

describe('the tree sent to the server', () => {
    it('keeps the join operators and drops empty groups', () => {
        const tree = toTree(
            draft({
                coverage: 'conditions',
                operator: 'OR',
                rows: [brand()],
                groups: [
                    { operator: 'AND', rows: [] },
                    { operator: 'OR', rows: [brand('notIn')] },
                ],
            }),
        );
        expect(tree?.operator).toBe('OR');
        expect(tree?.groups).toHaveLength(1);
        expect(tree?.groups[0].criteria[0].operator).toBe('notIn');
    });

    it('an unfinished row blocks the tree instead of being silently dropped', () => {
        const unfinished = draft({
            coverage: 'conditions',
            rows: [brand(), newRow('product.name', 'contains')],
        });
        expect(draftIssue(unfinished)).toBe('incomplete');
        expect(toTree(unfinished)).toBeNull();
    });

    it('types values per slice', () => {
        const total = (operator: string, from: string, to = ''): DraftRow => ({
            ...newRow('order.total', operator),
            from,
            to,
        });
        expect(rowValue(total('gte', '1 000,5'))).toBe(100050);
        expect(rowValue(total('between', '1', '2'))).toEqual({ start: 100, end: 200 });
        expect(rowValue(total('between', '2', '1'))).toBeNull();
        expect(rowValue(total('gt', 'abc'))).toBeNull();
        expect(rowValue({ ...newRow('counterparty.creditLimit', 'gt'), from: '50' })).toBe(50);
        expect(rowValue({ ...newRow('counterparty.active', 'eq'), flag: 'false' })).toBe(false);
    });
});

describe('simple view', () => {
    it('is offered only while the draft can be shown without losing anything', () => {
        expect(fitsSimple(draft({ rows: [brand()] }), 'product')).toBe(true);
        expect(fitsSimple(draft({ rows: [brand('notIn')] }), 'product')).toBe(false);
        expect(fitsSimple(draft({ rows: [brand(), brand()] }), 'product')).toBe(false);
        expect(fitsSimple(draft({ operator: 'OR', rows: [brand()] }), 'product')).toBe(false);
        expect(fitsSimple(draft({ groups: [{ operator: 'AND', rows: [] }] }), 'product')).toBe(
            false,
        );
        expect(fitsSimple(emptyDraft(), 'order')).toBe(false);
    });

    it('sets, replaces and removes the row of one field', () => {
        const added = withSimpleValues([], 'product.brand', [{ id: '1', label: 'A' }]);
        const replaced = withSimpleValues(added, 'product.brand', [{ id: '2', label: 'B' }]);
        expect(replaced.map(rowValue)).toEqual([['2']]);
        expect(withSimpleValues(replaced, 'product.brand', [])).toEqual([]);
    });
});

describe('reading a stored tree back', () => {
    const stored = draft({
        coverage: 'conditions',
        operator: 'OR',
        rows: [brand(), { ...newRow('order.total', 'between'), from: '1', to: '2.5' }],
        groups: [
            { operator: 'AND', rows: [{ ...newRow('counterparty.active', 'eq'), flag: 'true' }] },
        ],
        exclusions: [{ ...newRow('product.name', 'contains'), text: 'oil' }],
    });

    it('a saved tree comes back as the same tree', () => {
        const tree = toTree(stored);
        expect(toTree(fromTree(tree!))).toEqual(tree);
    });

    it('"everything" stays everything, and stored values get their names', () => {
        const all = draft({ coverage: 'all', exclusions: [brand()] });
        const read = fromTree(toTree(all)!);
        expect(read.coverage).toBe('all');
        expect([...storedIds(read)]).toEqual([['product.brand', ['7']]]);
        const named = withLabels(
            read,
            new Map([['product.brand', [{ id: '7', label: 'Brand A' }]]]),
        );
        expect(named.exclusions[0].values).toEqual([{ id: '7', label: 'Brand A' }]);
    });
});
