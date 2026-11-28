import { describe, expect, it } from 'vitest';
import type { SelectQueryBuilder } from 'typeorm';

import type { ListQueryConfig } from '../../list-filter-engine';
import {
    applySuggest,
    clampSuggestLimit,
    dedupeSuggestions,
    normalizeSuggestPrefix,
    suggestFetchLimit,
    suggestFromValues,
    suggestSpecFor,
} from '../../list-suggest';

const SPEC = { valueSql: '"c"."name"', whereSql: '"c"."active" IS TRUE' };
const CONFIG: ListQueryConfig = {
    fields: {
        name: { kind: 'string', sql: '"c"."name"', suggest: SPEC },
        code: { kind: 'string', sql: '"c"."code"' },
    },
    sortable: [],
    paramPrefix: 'f',
    defaultSql: '"c"."id"',
    tiebreakerSql: '"c"."id"',
    limits: { maxTextLength: 10 },
};
interface FakeQbResult {
    qb: SelectQueryBuilder<object>;
    calls: {
        where: [string, unknown?][];
        order: string[];
        limit: number[];
        select: string[];
        group: string[];
    };
}

function fakeQb(): FakeQbResult {
    const calls: {
        where: [string, unknown?][];
        order: string[];
        limit: number[];
        select: string[];
        group: string[];
    } = { where: [], order: [], limit: [], select: [], group: [] };
    const qb = {
        select: (sql: string) => (calls.select.push(sql), qb),
        andWhere: (sql: string, params?: unknown) => (calls.where.push([sql, params]), qb),
        orderBy: (sql: string) => (calls.order.push(sql), qb),
        addOrderBy: (sql: string) => (calls.order.push(sql), qb),
        groupBy: (sql: string) => (calls.group.push(sql), qb),
        limit: (n: number) => (calls.limit.push(n), qb),
    };
    return { qb: qb as unknown as SelectQueryBuilder<object>, calls };
}

describe('list suggestions', () => {
    it('clamps the limit to 1..20 with a default of 10', () => {
        expect(clampSuggestLimit(undefined)).toBe(10);
        expect(clampSuggestLimit(500)).toBe(20);
        expect(clampSuggestLimit(0)).toBe(1);
        expect(clampSuggestLimit(-3)).toBe(1);
    });

    it('accepts an empty or short prefix, trims it and rejects an oversized one', () => {
        expect(normalizeSuggestPrefix(CONFIG, '   ')).toBe('');
        expect(normalizeSuggestPrefix(CONFIG, ' a ')).toBe('a');
        expect(normalizeSuggestPrefix(CONFIG, ' ab ')).toBe('ab');
        expect(() => normalizeSuggestPrefix(CONFIG, 'x'.repeat(11))).toThrow('Invalid suggestion');
    });

    it('offers suggestions only for whitelisted fields', () => {
        expect(suggestSpecFor(CONFIG, 'name')).toBe(SPEC);
        expect(() => suggestSpecFor(CONFIG, 'code')).toThrow('No suggestions');
        expect(() => suggestSpecFor(CONFIG, 'toString')).toThrow('No suggestions');
        expect(() => suggestSpecFor(CONFIG, 'nope')).toThrow('No suggestions');
    });

    it('binds the escaped prefix, keeps the fixed condition and orders by the indexed expression', () => {
        const { qb, calls } = fakeQb();
        applySuggest(qb, SPEC, "50%_\\'; DROP TABLE x;--");
        const [sql, params] = calls.where[0]!;
        expect(sql).not.toContain('DROP');
        expect(params).toEqual({ suggestPrefix: "50\\%\\_\\\\'; DROP TABLE x;--" });
        expect(calls.where[1]![0]).toBe('"c"."active" IS TRUE');
        expect(calls.order).toEqual(['lower("c"."name") COLLATE "C"', '"c"."name"']);
    });

    it('lists the first values ordered by name for an empty prefix, without any match condition', () => {
        const { qb, calls } = fakeQb();
        applySuggest(qb, SPEC, '');
        expect(calls.where).toEqual([['"c"."active" IS TRUE', undefined]]);
        expect(calls.order[0]).toBe('lower("c"."name") COLLATE "C"');
    });

    it('matches the language-forgiving key and ranks best hits first when the spec has one', () => {
        const { qb, calls } = fakeQb();
        applySuggest(qb, { ...SPEC, searchKeySql: '"c"."searchKey"' }, 'ghbdtn');
        const [sql, params] = calls.where[0]!;
        expect(sql).toBe('"c"."searchKey" LIKE ANY(:langContains)');
        expect(params).toEqual({
            langExact: ['ghbdtn', 'privet'],
            langPrefix: ['ghbdtn%', 'privet%'],
            langContains: ['%ghbdtn%', '%privet%'],
        });
        expect(calls.order[0]).toContain('CASE WHEN "c"."searchKey" = ANY(:langExact)');
    });

    it('matches nothing when the typed text folds to nothing, instead of everything', () => {
        const { qb, calls } = fakeQb();
        applySuggest(qb, { ...SPEC, searchKeySql: '"c"."searchKey"' }, '%');
        expect(calls.where[0]![0]).toBe('1 = 0');
    });

    it('groups distinct values and ranks them by their best row', () => {
        const { qb, calls } = fakeQb();
        applySuggest(qb, { ...SPEC, searchKeySql: '"c"."k"', distinct: true, repeats: true }, 'ab');
        expect(calls.group).toEqual(['"c"."name"']);
        expect(calls.order[0]).toMatch(/^MIN\(CASE WHEN/);
    });

    it('fetches twice the rows only for values that repeat and are not already grouped', () => {
        expect(suggestFetchLimit(SPEC, 10)).toBe(10);
        expect(suggestFetchLimit({ ...SPEC, repeats: true }, 10)).toBe(20);
        expect(suggestFetchLimit({ ...SPEC, repeats: true, distinct: true }, 10)).toBe(10);
    });

    it('drops repeated and null values and stops at the limit', () => {
        const rows = ['a', 'a', null, 'b', 'c', 'd'].map(value => ({ value }));
        expect(dedupeSuggestions(rows, 3)).toEqual(['a', 'b', 'c']);
    });
});

describe('suggestFromValues', () => {
    const streams = [
        'order-state',
        'counterparty',
        'contract',
        'currency',
        'order-registration-result',
    ];

    it('lists the first values by name on an empty prefix, capped at the limit', () => {
        expect(suggestFromValues(streams, '', 3)).toEqual(['contract', 'counterparty', 'currency']);
        expect(suggestFromValues(streams, '   ', 2)).toHaveLength(2);
    });

    it('ranks exact, then prefix, then contains, and forgives case and layout', () => {
        expect(suggestFromValues(streams, 'ORDER', 10)).toEqual([
            'order-registration-result',
            'order-state',
        ]);
        expect(suggestFromValues(streams, 'state', 10)).toEqual(['order-state']);
        expect(suggestFromValues(streams, 'ЩКВУК', 10)).toEqual([
            'order-registration-result',
            'order-state',
        ]);
    });

    it('returns nothing for a query that folds to nothing or matches nothing', () => {
        expect(suggestFromValues(streams, '%%', 10)).toEqual([]);
        expect(suggestFromValues(streams, '999', 10)).toEqual([]);
    });
});
