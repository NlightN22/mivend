import { describe, it, expect } from 'vitest';
import {
    applyListFilter,
    clampSkip,
    clampTake,
    listSortSql,
    type ListFilter,
    type ListQueryConfig,
} from '../../list-filter-engine';

describe('clampTake', () => {
    it('defaults to 50, keeps 0 as count-only and bounds both ends', () => {
        expect(clampTake(undefined)).toBe(50);
        expect(clampTake(0)).toBe(0);
        expect(clampTake(-1)).toBe(0);
        expect(clampTake(25)).toBe(25);
        expect(clampTake(100000)).toBe(200);
    });
});

describe('clampSkip', () => {
    it('keeps a normal integer, floors negatives and undefined to 0', () => {
        expect(clampSkip(undefined)).toBe(0);
        expect(clampSkip(0)).toBe(0);
        expect(clampSkip(-10)).toBe(0);
        expect(clampSkip(20)).toBe(20);
        expect(clampSkip(2.7)).toBe(2);
    });
});

const config: ListQueryConfig = {
    fields: {
        name: {
            kind: 'string',
            sql: 'x.name',
            operators: ['eq', 'contains'],
            containsAlsoSql: 'x.alias',
        },
        active: { kind: 'boolean', sql: 'x.active' },
    },
    sortable: [],
    paramPrefix: 'p',
    defaultSql: 'x.id',
    tiebreakerSql: 'x.id',
    allowOr: false,
    limits: { maxConditions: 2, maxValues: 2, maxTextLength: 5 },
};

function run(filter: unknown): { sql: string; params: Record<string, unknown> } {
    let sql = '';
    let params: Record<string, unknown> = {};
    const qb = {
        andWhere: (s: string, p: Record<string, unknown>) => {
            sql = s;
            params = p;
        },
    };
    applyListFilter(config, qb as never, filter as ListFilter);
    return { sql, params };
}

describe('applyListFilter extensions', () => {
    it('matches contains against the extra SQL too, null-safe', () => {
        expect(run({ name: { contains: 'a_' } }).sql).toContain('x.alias ILIKE :p0');
        expect(run({ name: { contains: 'a' } }).params.p0).toBe('%a%');
    });

    it('restricts operators per field and handles booleans', () => {
        expect(() => run({ name: { notEq: 'a' } })).toThrow(/Unsupported/);
        expect(run({ active: { eq: false } }).params.p0).toBe(false);
        expect(() => run({ active: { eq: 'yes' } })).toThrow(/Unsupported/);
    });

    it('enforces optional limits and rejects _or when disallowed', () => {
        expect(() => run({ name: { eq: 'abcdef' } })).toThrow(/Invalid filter value/);
        expect(() => run({ name: { eq: 'a', contains: 'b' }, active: { eq: true } })).toThrow(
            /At most 2/,
        );
        expect(() => run({ _or: [{ active: { eq: true } }] })).toThrow(/_or/);
    });

    it('turns malformed shapes into user input errors', () => {
        for (const bad of [{ _and: {} }, { _and: [null] }, { name: 'x' }]) {
            expect(() => run(bad)).toThrow(/Invalid/);
        }
    });
});

describe('"Not specified" members of in/notIn lists', () => {
    const kinds: ListQueryConfig = {
        fields: {
            manager: { kind: 'string', sql: 'x.manager' },
            branch: { kind: 'id', sql: 'x.branch' },
            names: { kind: 'string', sql: 'x.names', array: true, operators: ['in', 'notIn'] },
            tags: {
                kind: 'string',
                sql: 'x.tags',
                array: true,
                wildcardSql: 'x.open',
                operators: ['in', 'notIn'],
            },
        },
        sortable: [],
        paramPrefix: 'q',
        defaultSql: 'x.id',
        tiebreakerSql: 'x.id',
    };
    function sqlOf(filter: unknown): { sql: string; params: Record<string, unknown> } {
        let sql = '';
        let params: Record<string, unknown> = {};
        const qb = {
            andWhere: (s: string, p: Record<string, unknown>) => {
                sql = s;
                params = p;
            },
        };
        applyListFilter(kinds, qb as never, filter as ListFilter);
        return { sql, params };
    }

    it('string in with an empty member also matches rows without a value', () => {
        const { sql, params } = sqlOf({ manager: { in: ['a', ''] } });
        expect(sql).toBe("(x.manager = ANY(:q0) OR x.manager IS NULL OR (x.manager)::text = '')");
        expect(params.q0).toEqual(['a']);
    });

    it('string in without the member stays a plain ANY, and an only-empty list matches just the unset rows', () => {
        expect(sqlOf({ manager: { in: ['a'] } }).sql).toBe('x.manager = ANY(:q0)');
        const only = sqlOf({ manager: { in: [''] } });
        expect(only.params.q0).toEqual([]);
        expect(only.sql).toContain('IS NULL');
    });

    it('string notIn keeps rows without a value unless the member asks to drop them', () => {
        expect(sqlOf({ manager: { notIn: ['a'] } }).sql).toBe(
            '(x.manager IS NULL OR NOT (x.manager = ANY(:q0)))',
        );
        const { sql, params } = sqlOf({ manager: { notIn: ['a', ''] } });
        expect(sql).toBe(
            "(x.manager IS NOT NULL AND (x.manager)::text <> '' AND x.manager <> ALL(:q0))",
        );
        expect(params.q0).toEqual(['a']);
    });

    it('id kind takes a null member and treats notIn and notEq like the string kind', () => {
        const inList = sqlOf({ branch: { in: [1, null] } });
        expect(inList.sql).toBe('(x.branch = ANY(:q0) OR x.branch IS NULL)');
        expect(inList.params.q0).toEqual([1]);
        expect(sqlOf({ branch: { notIn: [1] } }).sql).toBe(
            '(x.branch IS NULL OR NOT (x.branch = ANY(:q0)))',
        );
        expect(sqlOf({ branch: { notIn: [1, null] } }).sql).toBe('x.branch <> ALL(:q0)');
        expect(sqlOf({ branch: { notEq: 3 } }).sql).toBe('(x.branch IS NULL OR x.branch <> :q0)');
    });

    it('array fields match when the picked values overlap, and the empty member means no values at all', () => {
        expect(sqlOf({ names: { in: ['a'] } }).sql).toBe(
            'coalesce(x.names && CAST(:q0 AS text[]), false)',
        );
        expect(sqlOf({ names: { in: ['a', ''] } }).sql).toBe(
            '(coalesce(x.names && CAST(:q0 AS text[]), false) OR coalesce(cardinality(x.names), 0) = 0)',
        );
        expect(sqlOf({ names: { notIn: ['a'] } }).sql).toBe(
            'NOT coalesce(x.names && CAST(:q0 AS text[]), false)',
        );
        expect(sqlOf({ names: { notIn: ['a', ''] } }).sql).toBe(
            '(NOT coalesce(x.names && CAST(:q0 AS text[]), false) AND NOT coalesce(cardinality(x.names), 0) = 0)',
        );
        expect(() => sqlOf({ names: { eq: 'a' } })).toThrow(/Unsupported filter operator/);
    });

    it('a wildcard row matches every picked value and is dropped by none of them', () => {
        expect(sqlOf({ tags: { in: ['a'] } }).sql).toBe(
            '(coalesce(x.open, false) OR coalesce(x.tags && CAST(:q0 AS text[]), false))',
        );
        expect(sqlOf({ tags: { notIn: ['a'] } }).sql).toBe(
            '(NOT coalesce(x.open, false) AND NOT coalesce(x.tags && CAST(:q0 AS text[]), false))',
        );
    });

    it('still rejects a list that is not an array and a member that is not a number', () => {
        expect(() => sqlOf({ manager: { in: 'a' } })).toThrow(/Invalid filter value/);
        expect(() => sqlOf({ branch: { in: ['x'] } })).toThrow(/Invalid number/);
    });
});

describe('inGroup / notInGroup', () => {
    const grouped: ListQueryConfig = {
        fields: {
            customer: { kind: 'string', sql: 'x.customer', group: { sql: 'x.grp' } },
            plain: { kind: 'string', sql: 'x.plain' },
        },
        sortable: [],
        paramPrefix: 'g',
        defaultSql: 'x.id',
        tiebreakerSql: 'x.id',
    };
    function sqlOf(filter: unknown): { sql: string; params: Record<string, unknown> } {
        let sql = '';
        let params: Record<string, unknown> = {};
        const qb = {
            andWhere: (s: string, p: Record<string, unknown>) => {
                sql = s;
                params = p;
            },
        };
        applyListFilter(grouped, qb as never, filter as ListFilter);
        return { sql, params };
    }

    it('matches the group sql, not the column, and keeps the empty member', () => {
        const hit = sqlOf({ customer: { inGroup: ['a:b', ''] } });
        expect(hit.sql).toContain('x.grp = ANY(ARRAY(WITH RECURSIVE sub');
        expect(hit.sql).toContain("x.grp IS NULL OR (x.grp)::text = ''");
        expect(hit.params.g0).toEqual(['a:b']);
        expect(sqlOf({ customer: { notInGroup: ['a'] } }).sql).toContain(
            'NOT (x.grp = ANY(ARRAY(WITH RECURSIVE sub',
        );
        expect(sqlOf({ customer: { in: ['a'] } }).sql).toBe('x.customer = ANY(:g0)');
    });

    it('rejects the operators on a field without a group declaration', () => {
        expect(() => sqlOf({ plain: { inGroup: ['a'] } })).toThrow('Unsupported filter operator');
        expect(() => sqlOf({ plain: { notInGroup: ['a'] } })).toThrow('Unsupported');
    });

    it('uses the array overlap for a group that is a text array', () => {
        const arr: ListQueryConfig = {
            ...grouped,
            fields: {
                customer: {
                    kind: 'string',
                    sql: 'x.names',
                    group: { sql: 'x.groups', array: true },
                },
            },
        };
        let sql = '';
        applyListFilter(arr, { andWhere: (s: string) => (sql = s) } as never, {
            customer: { inGroup: ['a'] },
        });
        expect(sql).toContain('coalesce(x.groups && CAST(ARRAY(WITH RECURSIVE sub');
    });
});

describe('listSortSql', () => {
    const sortable: ListQueryConfig = {
        ...config,
        fields: { ...config.fields, name: { kind: 'string', sql: 'x.name' } },
        sortable: ['name'],
    };

    it('orders by the chosen whitelisted field, then newest id first', () => {
        expect(listSortSql(sortable, { name: 'ASC' })).toBe('x.name ASC NULLS LAST, x.id DESC');
        expect(listSortSql(sortable, undefined)).toBe('x.id DESC, x.id DESC');
    });

    it('refuses a field outside the whitelist', () => {
        expect(() => listSortSql(sortable, { active: 'ASC' })).toThrow('Cannot sort by "active"');
    });
});
