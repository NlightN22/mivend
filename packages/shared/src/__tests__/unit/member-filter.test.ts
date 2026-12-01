import { describe, expect, it } from 'vitest';
import type { SelectQueryBuilder } from 'typeorm';
import {
    MAX_FILTER_VALUES,
    applyMemberFilter,
    assertFilterValues,
    assertKnownMembers,
} from '../../member-filter';

function fakeQb(): { qb: SelectQueryBuilder<object>; calls: [string, object][] } {
    const calls: [string, object][] = [];
    const qb = {
        andWhere(sql: string, params: object) {
            calls.push([sql, params]);
            return qb;
        },
    } as unknown as SelectQueryBuilder<object>;
    return { qb, calls };
}

describe('applyMemberFilter', () => {
    it('adds nothing for empty or missing lists', () => {
        const { qb, calls } = fakeQb();
        applyMemberFilter(qb, 'r.status', 'status', { in: [], notIn: undefined });
        expect(calls).toEqual([]);
    });

    it('in with plain values uses IN', () => {
        const { qb, calls } = fakeQb();
        applyMemberFilter(qb, 'r.status', 'status', { in: ['a', 'b'] });
        expect(calls[0][0]).toBe('CAST(r.status AS TEXT) IN (:...statusIn)');
        expect(calls[0][1]).toEqual({ statusIn: ['a', 'b'] });
    });

    it('in with only the empty member means NULL or empty', () => {
        const { qb, calls } = fakeQb();
        applyMemberFilter(qb, 'r.by', 'by', { in: [''] });
        expect(calls[0][0]).toContain('IS NULL');
    });

    it('in combines Not specified with values', () => {
        const { qb, calls } = fakeQb();
        applyMemberFilter(qb, 'r.by', 'by', { in: ['x', ''] });
        expect(calls[0][0]).toContain(' OR ');
        expect(calls[0][1]).toEqual({ byIn: ['x'] });
    });

    it('notIn keeps NULL rows unless Not specified is excluded', () => {
        const a = fakeQb();
        applyMemberFilter(a.qb, 'r.by', 'by', { notIn: ['x'] });
        expect(a.calls[0][0]).toBe('(r.by IS NULL OR CAST(r.by AS TEXT) NOT IN (:...byNotIn))');
        const b = fakeQb();
        applyMemberFilter(b.qb, 'r.by', 'by', { notIn: ['x', ''] });
        expect(b.calls[0][0]).toContain('IS NOT NULL');
        expect(b.calls[0][1]).toEqual({ byNotIn: ['x'] });
    });
});

describe('filter value guards', () => {
    const many = Array.from({ length: MAX_FILTER_VALUES + 1 }, (_, i) => String(i));

    it('rejects a list above the cap in either direction', () => {
        const { qb } = fakeQb();
        expect(() => applyMemberFilter(qb, 'r.status', 'status', { in: many })).toThrow(/At most/);
        expect(() => applyMemberFilter(qb, 'r.status', 'status', { notIn: many })).toThrow(
            /At most/,
        );
        expect(() => assertFilterValues(many.slice(1), null, undefined)).not.toThrow();
    });

    it('accepts only keys of the fixed set, not inherited ones', () => {
        const known = { active: 'a', expired: 'b' };
        expect(() => assertKnownMembers(['active', 'expired'], known)).not.toThrow();
        expect(() => assertKnownMembers(undefined, known)).not.toThrow();
        expect(() => assertKnownMembers(['constructor'], known)).toThrow(/Unknown filter value/);
        expect(() => assertKnownMembers(['nope'], known)).toThrow(/Unknown filter value/);
    });
});

describe('applyMemberFilter with an expansion', () => {
    it('puts the expansion around the listed values and keeps the empty member', () => {
        const { qb, calls } = fakeQb();
        applyMemberFilter(
            qb,
            'r.grp',
            'grp',
            { in: ['a', ''] },
            arr => `(SELECT x FROM sub(${arr}))`,
        );
        expect(calls[0][0]).toContain(
            'CAST(r.grp AS TEXT) IN (SELECT x FROM sub(ARRAY[:...grpIn]::text[]))',
        );
        expect(calls[0][0]).toContain('IS NULL');
        expect(calls[0][1]).toEqual({ grpIn: ['a'] });
    });
});
