import { describe, expect, it } from 'vitest';

import { combineScope } from '../../scope-combine';
import { reportOf } from '../../scope-report';
import { judgeFreshness } from '../../slice-freshness.service';
import type { CriterionNode, CriterionResult, GroupNode } from '../../types';

const crit = (sliceKey: string, exclude = false): CriterionNode => ({
    sliceKey,
    operator: 'in',
    value: [],
    exclude,
});
const tree = (
    operator: 'AND' | 'OR',
    criteria: CriterionNode[],
    groups: GroupNode[] = [],
): GroupNode => ({ operator, criteria, groups });
const answers =
    (map: Record<string, CriterionResult>) =>
    (c: CriterionNode): CriterionResult =>
        map[c.sliceKey];

describe('combineScope', () => {
    it('AND needs every inclusion, OR needs one', () => {
        const a = crit('a');
        const b = crit('b');
        expect(combineScope(tree('AND', [a, b]), answers({ a: 'matched', b: 'matched' }))).toBe(
            'matched',
        );
        expect(combineScope(tree('AND', [a, b]), answers({ a: 'matched', b: 'not_matched' }))).toBe(
            'not_matched',
        );
        expect(combineScope(tree('OR', [a, b]), answers({ a: 'not_matched', b: 'matched' }))).toBe(
            'matched',
        );
        expect(
            combineScope(tree('OR', [a, b]), answers({ a: 'not_matched', b: 'not_matched' })),
        ).toBe('not_matched');
    });

    it('an unknown answer stays unknown unless another answer decides', () => {
        const a = crit('a');
        const b = crit('b');
        expect(combineScope(tree('AND', [a, b]), answers({ a: 'matched', b: 'unknown' }))).toBe(
            'unknown',
        );
        expect(combineScope(tree('AND', [a, b]), answers({ a: 'not_matched', b: 'unknown' }))).toBe(
            'not_matched',
        );
        expect(combineScope(tree('OR', [a, b]), answers({ a: 'matched', b: 'unknown' }))).toBe(
            'matched',
        );
        expect(combineScope(tree('OR', [a, b]), answers({ a: 'not_matched', b: 'unknown' }))).toBe(
            'unknown',
        );
    });

    it('a matching exclusion wins over a matching inclusion, an unknown one makes the answer unknown', () => {
        const root = tree('AND', [crit('in'), crit('out', true)]);
        expect(combineScope(root, answers({ in: 'matched', out: 'matched' }))).toBe('not_matched');
        expect(combineScope(root, answers({ in: 'matched', out: 'not_matched' }))).toBe('matched');
        expect(combineScope(root, answers({ in: 'matched', out: 'unknown' }))).toBe('unknown');
        expect(combineScope(root, answers({ in: 'not_matched', out: 'unknown' }))).toBe(
            'not_matched',
        );
    });

    it('nested groups and exclusions in nested groups are honoured', () => {
        const root = tree('OR', [crit('a')], [tree('AND', [crit('b'), crit('c', true)])]);
        expect(combineScope(root, answers({ a: 'not_matched', b: 'matched', c: 'matched' }))).toBe(
            'not_matched',
        );
        expect(
            combineScope(root, answers({ a: 'not_matched', b: 'matched', c: 'not_matched' })),
        ).toBe('matched');
    });
});

describe('reportOf', () => {
    const base = crit('counterparty.branch');
    const none = new Set<string>();

    it('reports the condition, with a code the client translates', () => {
        expect(reportOf(base, true, false, none)).toMatchObject({
            result: 'matched',
            reason: 'SCOPE_REASON_MATCHED',
        });
        expect(reportOf(base, false, false, none)).toMatchObject({
            result: 'not_matched',
            reason: 'SCOPE_REASON_NOT_MATCHED',
        });
        expect(reportOf({ ...base, exclude: true }, true, false, none).reason).toBe(
            'SCOPE_REASON_EXCLUDED',
        );
        expect(reportOf(crit('all'), false, false, none)).toMatchObject({
            result: 'matched',
            reason: 'SCOPE_REASON_ALL',
        });
    });

    it('a stale slice is unknown, never matched', () => {
        const stale = new Set(['counterparty.branch']);
        expect(reportOf(base, true, false, stale)).toMatchObject({
            result: 'unknown',
            reason: 'SCOPE_REASON_STALE_DATA',
        });
    });
});

describe('a slice removed from the code', () => {
    it('is unknown, never an error', () => {
        const gone = crit('counterparty.removed');
        expect(reportOf(gone, false, false, new Set())).toMatchObject({
            result: 'unknown',
            reason: 'SCOPE_REASON_SLICE_REMOVED',
        });
    });
});

describe('judgeFreshness', () => {
    const now = new Date('2026-12-12T12:00:00Z');
    const hoursAgo = (h: number): Date => new Date(now.getTime() - h * 3_600_000);

    it('marks a slice older than its allowed age and reports the oldest data date', () => {
        const dates = new Map([
            ['a', hoursAgo(50)],
            ['b', hoursAgo(1)],
        ]);
        const limits = new Map([
            ['a', 48],
            ['b', 48],
        ]);
        const fresh = judgeFreshness(dates, limits, now);
        expect([...fresh.stale]).toEqual(['a']);
        expect(fresh.dataDate).toEqual(hoursAgo(50));
    });

    it('a slice with no data at all is stale; with no aggregate the data date is now', () => {
        expect([
            ...judgeFreshness(new Map([['a', null]]), new Map([['a', 24]]), now).stale,
        ]).toEqual(['a']);
        expect(judgeFreshness(new Map(), new Map(), now).dataDate).toEqual(now);
    });
});
